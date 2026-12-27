import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { schemas } from "./commerce.ts";
import { problem, service, fail } from "./db.ts";
import type { Request, Response } from "express";

const item = z.looseObject({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  allergens: z.array(z.string()),
});
const cart = z.looseObject({
  items: z.array(item.extend({ quantity: z.number() })),
  total: z.number(),
  total_paise: z.number(),
  budget: z.number(),
  profile_budget: z.number(),
  request_budget: z.number().nullable(),
  budget_exclusive: z.boolean(),
  over_budget: z.boolean(),
  over_profile_budget: z.boolean(),
  version: z.number(),
});
const order = z.looseObject({
  order_id: z.string(),
  status: z.string(),
  timeline: z.array(z.looseObject({ status: z.string() })),
});
const tools: Record<string, [string, z.ZodObject, boolean]> = {
  search_restaurants: [
    "Find restaurants and matching dishes allowed by your profile. Price in INR, ETA in minutes.",
    z.looseObject({
      restaurants: z.array(
        z.looseObject({
          id: z.string(),
          name: z.string(),
          dishes: z.array(item),
        }),
      ),
    }),
    true,
  ],
  get_menu: [
    "List allowed dishes and optional reasons for blocked items.",
    z.looseObject({ dishes: z.array(item), blocked_count: z.number() }),
    true,
  ],
  view_cart: [
    "Read saved profile budget, current request limit, total and cart version. Report both limits separately.",
    cart,
    true,
  ],
  add_to_cart: [
    "Edit a cart. For under ₹300 send budget 300 and budget_exclusive true, never subtract one. Keep the original request limit across edits. For a swap use get_menu once, then set mode with swap_dish_id (old), dish_id (new), unchanged quantity and expected_version. Use set and zero for removal. Ask before replacing a cart.",
    cart,
    false,
  ],
  preview_order: [
    "Review items, limits, total, address and ETA. Use accept_over_budget only after explicit budget approval. Always show the returned preview and STOP for separate confirmation. Follow next_step.",
    cart.extend({
      confirmation_id: z.string(),
      expires_at: z.string(),
      requires_high_value_ack: z.boolean(),
      requires_website_approval: z.boolean(),
      next_step: z.string(),
    }),
    false,
  ],
  place_order: [
    "Place only after fresh customer confirmation of the displayed preview. Budget approval alone does not authorize placement. Require separate approval above INR 2000.",
    order,
    false,
  ],
  track_order: [
    "Read your order status and timeline. Defaults to the most recent order.",
    order,
    true,
  ],
  cancel_order: [
    "Cancel your placed or accepted order after user approval.",
    order,
    false,
  ],
};
export async function handle(req: Request, res: Response) {
  const server = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
  for (const [name, [description, outputSchema, read]] of Object.entries(
    tools,
  )) {
    server.registerTool(
      name,
      {
        description,
        inputSchema: schemas[name],
        outputSchema,
        annotations: {
          readOnlyHint: read,
          destructiveHint: !read && name !== "preview_order",
          idempotentHint: read,
          openWorldHint: false,
        },
      },
      async (args: any) => {
        try {
          const value = await service(res.locals.uid, name, args, {
            kind: res.locals.kind,
            id: res.locals.id,
          });
          const summary = value.status
            ? value.order_id + " " + value.status
            : value.total_paise != null
              ? "Cart total ₹" +
                value.total +
                " · Saved budget ₹" +
                value.profile_budget +
                (value.request_budget != null
                  ? " · Request " +
                    (value.budget_exclusive ? "under " : "up to ") +
                    "₹" +
                    value.request_budget
                  : "") +
                (value.next_step ? " · " + value.next_step : "")
              : value.restaurants
                ? value.restaurants.length + " restaurants"
                : value.dishes.length + " dishes";
          return {
            content: [{ type: "text" as const, text: summary }],
            structuredContent: value,
          };
        } catch (e) {
          const p = problem(e);
          return {
            isError: true,
            content: [{ type: "text" as const, text: JSON.stringify(p) }],
          };
        }
      },
    );
  }
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => void server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
}
export async function connect(url: string, token: string) {
  const client = new Client({ name: "genie-web", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(url + "/mcp"), {
    requestInit: {
      headers: { Authorization: "Bearer " + token },
      redirect: "error",
    },
  });
  await client.connect(transport, { timeout: 9000 });
  return client;
}
export function caller(client: Client, emit: (event: any) => void) {
  let steps = 0;
  return async (tool: string, args: any) => {
    if (++steps > 8) throw fail("STEP_LIMIT", "Please try a narrower request.");
    const start = Date.now();
    try {
      const reply: any = await client.callTool(
        { name: tool, arguments: args },
        undefined,
        { timeout: 12000 },
      );
      const value = reply.structuredContent;
      if (reply.isError) {
        let detail;
        try {
          detail = JSON.parse(reply.content[0].text);
        } catch {}
        throw Object.assign(
          fail("INVALID_INPUT", "Check the tool arguments."),
          detail,
        );
      }
      if (!value)
        throw fail("TOOL_ERROR", "No tool result. Refresh before retrying.");
      emit({
        tool,
        args,
        ms: Date.now() - start,
        result: value.restaurants
          ? {
              matches: value.total,
              restaurants: value.restaurants
                .slice(0, 3)
                .map((v: any) => v.name),
            }
          : value.dishes
            ? { count: value.dishes.length }
            : value,
      });
      return value;
    } catch (e) {
      const p = problem(e);
      emit({ tool, args, ms: Date.now() - start, code: p.code, result: p });
      throw e;
    }
  };
}
