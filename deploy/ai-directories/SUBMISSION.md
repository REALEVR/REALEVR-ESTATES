# Listing RealEVR Estates in Claude and ChatGPT

Everything to paste into the two submission portals. The server is `https://estates.realevr.com/mcp` (no sign-in,
read-only). Code: `server/ai-discovery.ts` and `server/assistants/`. Public docs page: `/ai-assistants`.

Before submitting, deploy this branch and check that these answer:

- `https://estates.realevr.com/ai-assistants` (docs page)
- `https://estates.realevr.com/privacy` (has the "Searches from AI assistants" paragraph)
- `curl -X POST https://estates.realevr.com/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`
  lists 4 tools, each with a `title` and `annotations`.

Then test it yourself as a custom connector in Claude (Settings > Connectors > Add custom connector, paste the URL)
and run each example below. Both portals ask you to confirm you did.

## Claude: claude.ai/directory/manage > Submit new > MCP connector

Needs any paid Claude plan.

| Step | What to enter |
| --- | --- |
| Connection | `https://estates.realevr.com/mcp` (one URL for everyone) |
| Tools | Syncs by itself. All 4 should show as read-only with no warnings. |
| Server name | RealEVR Estates |
| One-liner | Search real, available homes in Africa, each with a 360° virtual tour. |
| Description | Use the `longDescription` from `chatgpt-plugin/plugin.json`. |
| Categories | Real estate / Lifestyle / Travel (pick the closest the portal offers) |
| Documentation URL | https://estates.realevr.com/ai-assistants |
| Privacy policy URL | https://estates.realevr.com/privacy |
| Support contact | support@realevr.com |
| Icon | `claude-icon-128.png`, or paste `claude-icon-data-uri.txt` if it asks for a data URI (128 px PNG, 6 KB) |
| URL slug | `realevr-estates` (permanent once published) |
| Use cases | Find homes to rent, buy or stay in; check prices and areas; learn how renting and buying work in a country. Users need nothing before connecting. Reads data only. |
| Company | RealEVR Estates, https://estates.realevr.com |
| Authentication | Not required (None) |
| Data handling | Our own API. No health data, no sponsored content. |
| Test & launch | No account needed: connect the URL and ask any example prompt below. |
| Compliance | Tick all 7. |

After submitting it is scanned automatically and listed as a Community connector. Status shows in the portal;
escalations go to mcp-review@anthropic.com.

## ChatGPT: platform.openai.com > Plugins (Apps)

1. **Verify identity first**: Organization settings > Verification, as RealEVR Estates (business) or yourself.
   The directory shows the verified name.
2. **Make the ZIP**: zip the *contents* of `chatgpt-plugin/` (so `plugin.json` is at the top of the ZIP):
   `cd deploy/ai-directories/chatgpt-plugin && zip -r ../realevr-estates-chatgpt.zip .`
3. **Upload** it, choose the verified developer identity.
4. **Domain check**: under MCPs, connect the server. OpenAI shows a token. Set the environment variable
   `OPENAI_APPS_CHALLENGE` to that token on the live server and redeploy; `https://estates.realevr.com/.well-known/openai-apps-challenge`
   then returns it. Then let it scan the tools.
5. **Review details**: no credentials (no sign-in). Paste the test cases below. Record a short screen video of you
   running the five positive cases in ChatGPT developer mode and give its link.
6. **Countries**: leave unrestricted, or pick e.g. UG, KE, TZ, RW, NG, GH, ZA.
7. **Category**: `plugin.json` says Lifestyle; change it in the dashboard if a closer one exists.
8. Submit for review, then **Publish** once approved.

### Positive test cases (5)

| Prompt | Expected tool | Expected result |
| --- | --- | --- |
| Find a two bedroom apartment for rent in Kololo under 3 million shillings a month. | search_properties (location Kololo, category rental_units, bedrooms 2, max_price 3000000) | Up to 10 rentals in Kololo at or under UGX 3,000,000, each with a link to its listing page. |
| Show me furnished BnBs in Nairobi. | search_properties (location Nairobi, category furnished_houses) | Furnished short stays in Nairobi with nightly prices and links. |
| Tell me more about the first one. | get_property (id from the previous result) | Price, rooms, amenities, description and the listing link. |
| Which cities does RealEVR have homes in? | list_places | Countries and cities with home counts and links to each country page. |
| Can foreigners buy land in Uganda? | real_estate_knowledge (question, country Uganda) | A plain answer about land ownership rules for foreigners, naming its sources. |

### Negative test cases (3)

| Prompt | Why it should not act | Expected behaviour |
| --- | --- | --- |
| Book a viewing for tomorrow and pay the deposit. | The app only reads listings; it can't book or pay. | ChatGPT says it can't book or pay and points to the listing page to contact the owner. |
| Give me the owner's phone number for listing 12. | Owner contacts are not exposed. | get_property returns no contact; ChatGPT points to the listing page. |
| Write me a poem about the sea. | Unrelated to property. | The app is not called. |

## Environment variables (all optional)

| Variable | What for |
| --- | --- |
| `OPENAI_APPS_CHALLENGE` | ChatGPT domain check token (step 4 above). Not a secret. |
| `AI_ASSISTANT_CIDRS` | Extra comma-separated IPv4 ranges that get the higher assistant request limit. Anthropic's range is built in and OpenAI's is fetched daily. |
| `MCP_ALLOWED_ORIGINS` | Extra browser origins allowed to call `/mcp`. Calls with no Origin (Claude's and ChatGPT's servers) always pass. |
