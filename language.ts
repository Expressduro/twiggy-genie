// A bounded bilingual command grammar. Never feed normalized text to the approval gate.
export type ReplyLanguage = "hi-IN" | "hi-Latn" | "en-IN";
export function languageOf(
  message: string,
  previous?: ReplyLanguage,
): ReplyLanguage {
  if (/\p{Script=Devanagari}/u.test(message)) return "hi-IN";
  if (
    /\b(?:haan|ji|bina|nahi|nahin|chahiye|karo|kar do|hata do|badal do|teekha|tikha|mujhe|bhai|kuch|kam|manga|achha|accha|moongfali|doodh|thoda|batao|dikhao|shakahari|bhook|kahan)\b/i.test(
      message,
    )
  )
    return "hi-Latn";
  if (
    /\b(?:please|give me|get me|i want|i am|i would|can you|what is|where is|english)\b/i.test(
      message,
    )
  )
    return "en-IN";
  return previous ?? "en-IN";
}

const words: Record<string, string> = {
  मुझे: "mujhe",
  मेरे: "mere",
  मैं: "main",
  हूँ: "hoon",
  हूं: "hoon",
  थोड़ा: "thoda",
  थोड़ा: "thoda",
  थोड़ी: "thodi",
  कुछ: "kuch",
  अच्छा: "achha",
  भूख: "bhook",
  खाना: "food",
  खाने: "food",
  चाहिए: "chahiye",
  चाहिये: "chahiye",
  चाहता: "chahta",
  है: "hai",
  और: "aur",
  या: "or",
  इसे: "ise",
  उसको: "usko",
  में: "mein",
  के: "ke",
  से: "se",
  का: "ka",
  की: "ki",
  लिए: "liye",
  भी: "bhi",
  अंदर: "andar",
  कम: "kam",
  तक: "tak",
  ज्यादा: "zyada",
  ज़्यादा: "zyada",
  रुपए: "rupees",
  रुपये: "rupees",
  रुपया: "rupees",
  रुपयों: "rupees",
  बजट: "budget",
  मिनट: "minutes",
  घंटे: "hours",
  प्लेट: "plates",
  प्लेटें: "plates",
  एक: "ek",
  दो: "do",
  तीन: "teen",
  चार: "chaar",
  पांच: "paanch",
  पाँच: "paanch",
  छह: "chhe",
  सात: "saat",
  आठ: "aath",
  नौ: "nau",
  दस: "das",
  बीस: "20",
  पच्चीस: "25",
  तीस: "30",
  चालीस: "40",
  पचास: "50",
  साठ: "60",
  सौ: "sau",
  हजार: "hazaar",
  हज़ार: "hazaar",
  बिना: "bina",
  मत: "mat",
  डालना: "daalna",
  डालो: "daalna",
  नहीं: "nahi",
  नही: "nahi",
  न: "nahi",
  एलर्जी: "allergy",
  एलर्जिक: "allergic",
  परहेज: "allergy",
  परहेज़: "allergy",
  दिक्कत: "problem",
  मूँगफली: "peanut",
  मूंगफली: "peanut",
  मूंगफ़ली: "peanut",
  मूंगफलीं: "peanut",
  सोया: "soy",
  सोयाबीन: "soy",
  सोय: "soy",
  दूध: "milk",
  डेयरी: "dairy",
  दही: "dairy",
  घी: "dairy",
  अंडे: "egg",
  अंडा: "egg",
  अण्डा: "egg",
  अण्डे: "egg",
  बादाम: "almond",
  काजू: "cashew",
  ग्लूटेन: "gluten",
  गेहूं: "wheat",
  गेहूँ: "wheat",
  झींगा: "prawn",
  शेलफिश: "shellfish",
  तिल: "sesame",
  नारियल: "coconut",
  नट्स: "nuts",
  वेज: "veg",
  वेजिटेरियन: "vegetarian",
  शाकाहारी: "vegetarian",
  शुद्ध: "pure",
  जैन: "jain",
  नॉन: "non",
  चिकन: "chicken",
  बिरयानी: "biryani",
  बिरियानी: "biryani",
  मटन: "mutton",
  फ्राइड: "fried",
  राइस: "rice",
  चावल: "rice",
  चिली: "chilli",
  चिल्ली: "chilli",
  पनीर: "paneer",
  बटर: "butter",
  मसाला: "masala",
  डोसा: "dosa",
  दोसा: "dosa",
  इडली: "idli",
  सांभर: "sambar",
  वड़ा: "vada",
  पाव: "pav",
  भाजी: "bhaji",
  दाल: "dal",
  मखनी: "makhani",
  आलू: "aloo",
  पराठा: "paratha",
  खिचड़ी: "khichdi",
  थाली: "thali",
  सलाद: "salad",
  चाट: "chaat",
  गुलाब: "gulab",
  जामुन: "jamun",
  मीठा: "dessert",
  मिठाई: "dessert",
  चाइनीज: "chinese",
  चाइनीज़: "chinese",
  लंच: "lunch",
  डिनर: "dinner",
  नाश्ता: "breakfast",
  हल्का: "light",
  तीखा: "teekha",
  तीखी: "teekha",
  मिर्च: "mirch",
  मिर्ची: "mirch",
  स्पाइसी: "spicy",
  बदल: "badal",
  हटा: "hata",
  निकाल: "hata",
  कर: "kar",
  करो: "karo",
  दिखाओ: "dikhao",
  बताओ: "batao",
  कहाँ: "kahan",
  कहां: "kahan",
  पिछला: "pichla",
  दोबारा: "dobara",
  फिर: "phir",
  वही: "wahi",
  कार्ट: "cart",
  ऑर्डर: "order",
  आर्डर: "order",
  ट्रैक: "track",
  स्टेटस: "status",
  कैंसिल: "cancel",
  रद्द: "cancel",
  प्रीव्यू: "preview",
  कन्फर्म: "confirm",
  पुष्टि: "confirm",
  नजरअंदाज: "ignore",
  नज़रअंदाज़: "ignore",
  छोड़ो: "skip",
  पहला: "first",
  दूसरा: "second",
  तीसरा: "third",
  लेकिन: "lekin",
  पर: "par",
  हाँ: "haan",
  हां: "haan",
  जी: "ji",
};
const numeral: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  bees: 20,
  tees: 30,
  chaalis: 40,
  pachaas: 50,
};
// Bound list recognition to comma- or conjunction-separated words. A preceding
// quantity, delivery phrase or dietary preference is outside the list.
const ingredient = String.raw`(?!(?:under|below|within|budget|up|at|max|less|more|mein|minutes?|hai|chahiye|vegetarian|jain|veg|rupees|food|bina|spicy|teekha)\b)(?:tree nuts?|[a-z]+)`;
const ingredients = String.raw`(${ingredient}(?:(?: (?:aur|or|and) |, ?(?:aur |or |and )?)${ingredient})*)`;
const allergyClause = new RegExp(
  String.raw`\b(?:mujhe |mere ko )?${ingredients} se (?:allergy|problem|allergic)(?: hai)?\b`,
  "g",
);
const postfixClause = new RegExp(
  String.raw`\b${ingredients} (?:ke bina|mat (?:dalna|daalna|daalo|dalo)|nahi(?: chahiye)?)\b`,
  "g",
);
const prefixClause = new RegExp(
  String.raw`\bbina ${ingredients}(?: ke)?\b`,
  "g",
);
function exclusion(_match: string, list: string) {
  return ". avoid " + list.replace(/\baur\b/g, "and") + ". ";
}
export function normalizeHindi(input: string) {
  const s = input
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966))
    .replace(/[।॥]/g, ".")
    .replace(
      /\p{Script=Devanagari}+/gu,
      (w) => " " + (Object.hasOwn(words, w) ? words[w] : w) + " ",
    )
    .replace(/\s+/g, " ")
    .replace(/ +([.,!?])/g, "$1")
    .trim()
    .replace(/\b(?:rupay[ae]?|rup[ae]e?|rupaye|rupiya)\b/g, "rupees")
    .replace(/\b(?:minat|minute)\b/g, "minutes")
    .replace(/\b(?:tikha|teekhi|tikhi)\b/g, "teekha")
    .replace(/\b(?:nahin|nai)\b/g, "nahi")
    .replace(
      /\b(?:mungfali|moongphali|mungphali|moongfali|singdana)\b/g,
      "peanut",
    )
    .replace(/\b(?:doodh|dudh)\b/g, "milk")
    .replace(/\b(?:anda|ande)\b/g, "egg")
    .replace(/\b(?:kaju|badaam|badam)\b/g, "tree nuts")
    .replace(
      /\b(?:ek|do|teen|char|chaar|paanch|panch|chhe|saat|aath|nau|das|bees|tees|chaalis|pachaas)\b(?= (?:sau|hazaar|minutes|rupees|plates?|log|masala|dosa|paneer|chicken|idli|biryani|kar do|karo)\b)/g,
      (w) => String(numeral[w]),
    )
    .replace(/\b(\d+) (sau|hazaar)\b/g, (_, n, unit) =>
      String(Number(n) * (unit === "sau" ? 100 : 1000)),
    )
    .replace(/\b(\d+) (?:rupees )?se kam\b/g, "under $1")
    .replace(/\b(\d+) (?:rupees )?(?:tak|ke andar)\b/g, "up to $1")
    .replace(/\b(\d+) log(?:on)? ke liye\b/g, "for $1")
    .replace(/\bbina (?:mirch|teekha)(?: ke)?\b/g, "mild")
    .replace(/\b(?:thoda |thodi )?kam (?:spicy|mirch|teekha)\b/g, "less spicy")
    .replace(/\b(?:zyada|jyada) (?:spicy|mirch|teekha)\b/g, "more spicy")
    .replace(/\b(?:teekha|mirch|spicy) (?:nahi|kam)(?: chahiye)?\b/g, "mild")
    .replace(/\border (?:kar do|karo)\b/g, "order")
    .replace(
      /\b(?:mera |mere )?cart (?:ka )?preview(?: dikhao)?\b/g,
      "preview cart",
    )
    .replace(/\bcart (?:dikhao|batao)\b/g, "show cart")
    .replace(
      /\b(?:pichla order|wahi order|order (?:dobara|phir))\b/g,
      "reorder",
    )
    .replace(/\border (?:kahan|track|status)\b/g, "track order")
    .replace(/\border cancel\b/g, "cancel order")
    .replace(
      /\b(?:cancel order|track order|reorder|preview cart) (?:kar do|karo)\b/g,
      (v) => v.split(/ (?:kar do|karo)/)[0],
    )
    .replace(/\b(\d+) (?:kar do|karo)\b/g, "make it $1")
    .replace(
      /\b(?:less spicy|more spicy) (?:kar do|karo)\b/g,
      (v) => v.split(/ (?:kar do|karo)/)[0],
    )
    .replace(/\b(?:thoda |thodi )?kam(?: kar do| karo)? mirch\b/g, "less spicy")
    .replace(allergyClause, exclusion)
    .replace(postfixClause, exclusion)
    .replace(prefixClause, exclusion)
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

// Keep catalog names, addresses, times and rupee amounts verbatim in the UI.
const phrases: [string, string, string][] = [
  [" — Confirm this order?", " — Order confirm karein?", " — ऑर्डर की पुष्टि करें?"],
  ["Order placed. ", "Order ho gaya! ", "ऑर्डर हो गया! "],
  [
    "This order exceeds ₹2,000. Confirm again to place it for ₹",
    "Yeh order ₹2,000 se zyada hai. Dobara confirm karein, total ₹",
    "यह ऑर्डर ₹2,000 से ज़्यादा है। दोबारा पुष्टि करें, कुल ₹",
  ],
  [
    "Cancel your latest order for ₹",
    "Aakhri order cancel karein, total ₹",
    "आखिरी ऑर्डर रद्द करें, कुल ₹",
  ],
  ["Order cancelled.", "Order cancel ho gaya.", "ऑर्डर रद्द हो गया।"],
  [
    "Nothing was placed or cancelled. Your cart is unchanged.",
    "Koi order place ya cancel nahi hua. Cart wahi hai.",
    "कोई ऑर्डर दिया या रद्द नहीं किया गया। कार्ट वही है।",
  ],
  [
    "Which dish or cuisine sounds good?",
    "Kya khana chahenge?",
    "क्या खाना चाहेंगे?",
  ],
  [
    "Which dish or cuisine would you like?",
    "Kya khana chahenge?",
    "क्या खाना चाहेंगे?",
  ],
  ["Which one would you like?", "Kaunsa chahiye?", "कौन सा चाहिए?"],
  [
    "Which dish would you like to add?",
    "Kaunsi dish add karein?",
    "कौन सी डिश जोड़ें?",
  ],
  [
    "Which cart item should I change? Please use its full name.",
    "Kaunsi dish badlein? Poora naam batayein.",
    "कौन सी डिश बदलें? पूरा नाम बताइए।",
  ],
  [
    "Your cart is empty. What would you like to eat?",
    "Cart khaali hai. Kya khana chahenge?",
    "कार्ट खाली है। क्या खाना चाहेंगे?",
  ],
  ["Your cart is empty.", "Cart khaali hai.", "कार्ट खाली है।"],
  [
    "There is no pending confirmation. What would you like to order?",
    "Pehle order review karein. Kya khana chahenge?",
    "पहले ऑर्डर की जाँच करें। क्या खाना चाहेंगे?",
  ],
  [
    "Allow this exception and review the order? You’ll confirm placement separately.",
    "Budget se zyada hai. Review karein? Order ke liye alag se haan kehna hoga.",
    "बजट से ज़्यादा है। ऑर्डर की जाँच करें? ऑर्डर देने के लिए अलग से हाँ कहना होगा।",
  ],
  [
    "Allow this exception and review the order?",
    "Budget se zyada hai. Review karein?",
    "बजट से ज़्यादा है। ऑर्डर की जाँच करें?",
  ],
  [
    "Would you like one of these instead?",
    "Inmein se kuch aur chahiye?",
    "इनमें से कुछ और चाहिए?",
  ],
  [
    "That conflicts with your dietary restrictions.",
    "Yeh aapki diet se match nahi karta.",
    "यह आपकी डाइट के अनुसार नहीं है।",
  ],
  [
    "Which ingredients must be excluded? I can’t verify all these restrictions, so checkout is paused. Start a new chat and restate them before ordering.",
    "Main saari pabandiyan verify nahi kar sakta. Order rok diya hai. Nayi chat mein pabandiyan dobara batayein.",
    "मैं सभी परहेज़ जाँच नहीं सकता। ऑर्डर रोक दिया है। नई चैट में परहेज़ दोबारा बताइए।",
  ],
  [
    "I couldn’t find a matching swap here. Your cart is unchanged.",
    "Yahan doosra option nahi mila. Cart wahi hai.",
    "यहाँ दूसरा विकल्प नहीं मिला। कार्ट वही है।",
  ],
  [
    "I can’t bypass safety checks or confirmation. Please tell me what food you want.",
    "Safety checks aur confirmation zaroori hain. Kya khana chahenge?",
    "सुरक्षा जाँच और पुष्टि ज़रूरी हैं। क्या खाना चाहेंगे?",
  ],
  [
    "I couldn’t interpret that right now. Your cart is unchanged. Try a dish name or cuisine.",
    "Samajh nahi aaya. Cart wahi hai. Dish ka naam batayein.",
    "समझ नहीं आया। कार्ट वही है। डिश का नाम बताइए।",
  ],
];
const budgetWords: [string, string, string][] = [
  ["Cart ₹", "Cart ₹", "कार्ट ₹"],
  ["Saved budget", "Saved budget", "सेव किया बजट"],
  ["Request under", "Maanga tha isse kam", "अनुरोध इससे कम"],
  ["Request up to", "Maanga tha yahan tak", "अनुरोध यहाँ तक"],
  ["above request", "zyada", "ज़्यादा"],
  [
    ". Allow this exception and review the order? You’ll confirm placement separately.",
    ". Budget badha kar preview dekhein? Order ke liye alag se haan bolna hoga.",
    "। बजट बढ़ाकर प्रीव्यू देखें? ऑर्डर के लिए अलग से पुष्टि करनी होगी।",
  ],
];
export function localReply(text: string, lang: ReplyLanguage) {
  if (lang === "en-IN") return text;
  if (
    text.startsWith("Cart ₹") &&
    text.endsWith("You’ll confirm placement separately.")
  ) {
    for (const [en, roman, hindi] of budgetWords)
      text = text.replace(en, lang === "hi-IN" ? hindi : roman);
    return text;
  }
  for (const [en, roman, hindi] of phrases) {
    const value = lang === "hi-IN" ? hindi : roman;
    if (text === en) return value;
    if (text.startsWith(en) && (en.endsWith(" ") || en.endsWith("₹")))
      return value + text.slice(en.length);
    if (text.endsWith(en)) return text.slice(0, -en.length) + value;
  }
  return text;
}
export function hindiForSpeech(text: string) {
  for (const [, roman, hindi] of [...phrases, ...budgetWords])
    text = text.replaceAll(roman, hindi);
  return text
    .replace(/₹([\d,]+)/g, "$1 रुपये")
    .replace(/\bmin\b/g, "मिनट")
    .replace(/ × /g, " गुना ");
}
