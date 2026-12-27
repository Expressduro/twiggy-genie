{
  const root = document.documentElement;
  const toggle = document.querySelector(".theme-toggle");
  const system = matchMedia("(prefers-color-scheme: dark)");
  const narrow = matchMedia("(max-width: 850px)");
  let choice;
  try {
    choice = localStorage.getItem("twiggy.theme");
  } catch {}
  function apply() {
    const dark = choice ? choice === "dark" : system.matches;
    root.dataset.theme = dark ? "dark" : "light";
    toggle.setAttribute("aria-pressed", String(dark));
    toggle.title = dark ? "Switch to light mode" : "Switch to dark mode";
    document.querySelector("meta[name=theme-color]").content = dark
      ? "#171c1a"
      : "#fbf7ed";
  }
  apply();
  system.addEventListener("change", apply);
  toggle.addEventListener("click", () => {
    choice = root.dataset.theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("twiggy.theme", choice);
    } catch {}
    apply();
  });

  const page = document.querySelector("#page");
  let previous = "Genie";
  function dismiss() {
    if (!narrow.matches || !page.classList.contains("Cart")) return;
    const target = ["Genie", "Discover", "Orders"].includes(previous)
      ? ".nav." + previous
      : "#account";
    document.querySelector(target)?.click();
    document.querySelector(".nav.Cart")?.focus();
  }
  function syncSheet(changes) {
    const transition = changes?.find(
      (change) =>
        change.type === "attributes" &&
        change.oldValue &&
        change.oldValue !== "Cart",
    );
    if (transition) previous = transition.oldValue;
    const heading = page.querySelector(":scope > .col > .heading");
    if (
      !heading ||
      !page.classList.contains("Cart") ||
      heading.querySelector(".close-sheet")
    )
      return;
    const close = document.createElement("button");
    close.className = "close-sheet";
    close.type = "button";
    close.setAttribute("aria-label", "Close cart");
    close.textContent = "×";
    close.onclick = dismiss;
    heading.append(close);
    if (
      narrow.matches &&
      (transition || document.activeElement === document.body)
    )
      close.focus({ preventScroll: true });
  }
  new MutationObserver(syncSheet).observe(page, {
    attributeFilter: ["class"],
    attributeOldValue: true,
    childList: true,
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]"))
      dismiss();
  });
  page.addEventListener("click", (e) => {
    if (e.target === page) dismiss();
  });
  syncSheet();
}
