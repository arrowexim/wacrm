# Claude connector (hosted MCP)

OrchidBird serves an MCP endpoint at `https://<your-crm>/api/mcp`, so Claude
(web, desktop and phone) can work in the CRM directly.

## Connect

1. In Claude: Settings → Connectors → Add custom connector.
2. Name: `OrchidBird CRM`. URL: `https://crm.arrowexim.com/api/mcp`. Leave the OAuth fields empty.
3. Click Connect, sign in to the CRM if asked, and press **Allow**. Only an owner or admin can connect.

Each connection creates an API key named "Claude connector (…)" with the
`mcp:full` scope. Revoke it in Settings → API keys to disconnect.

For Claude Code or other MCP clients, you can also make a key by hand with
the `mcp:full` scope and send it as `Authorization: Bearer wacrm_live_…`.

## Tools

- Overview: `crm_overview`
- Contacts, leads, tasks: `search_contacts`, `get_contact`, `save_contact`, `add_contact_note`, `list_tags`, `list_leads`, `get_lead`, `save_lead`, `log_lead_activity`, `list_tasks`, `save_task`
- WhatsApp: `list_conversations`, `get_messages`, `send_whatsapp_message`, `list_whatsapp_templates`, `send_whatsapp_template`, `update_conversation`
- Stock and orders: `list_products`, `adjust_stock`, `list_raw_lots`, `list_orders`, `update_quotation`, `list_invoices`, `set_invoice_status`
- Campaigns and social: `list_email_campaigns`, `create_email_campaign`, `start_email_campaign`, `list_social_posts`, `create_social_post`, `list_ad_campaigns`, `set_ad_campaign_active`

Tools that reach buyers or spend money are marked as open-world, so Claude
asks before using them.

## Who can connect

By default only the first account (the owner's) can connect. To open it up:

- `MCP_ACCOUNT_IDS=<id>,<id>`: only these accounts.
- `MCP_OPEN_TO_ALL=true`: every account.
