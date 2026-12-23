// Grouped activity email for the TreeMapper admin list
// (ADMIN_NOTIFICATION_EMAILS). Context is built by renderActivity in
// admin-notifications/admin-digest.ts. Every value is printed
// with {{ }} so handlebars escapes it: project names, species names and
// domains are typed by users.
export const adminActivityTemplate = `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>{{heading}}</title>
  <style>
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    body { margin: 0 !important; padding: 0 !important; width: 100% !important; }
    a { color: #15803d; }
    @media only screen and (max-width: 620px) {
      .container { width: 100% !important; }
      .px { padding-left: 24px !important; padding-right: 24px !important; }
      .h1 { font-size: 22px !important; line-height: 30px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background-color:#f4f4f5;">
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:#f4f4f5;">{{preheader}}</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f4f5;">
    <tr>
      <td align="center" style="padding:40px 16px;">

        <table role="presentation" class="container" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px; max-width:560px;">

          <!-- Brand -->
          <tr>
            <td class="px" style="padding:0 8px 20px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="font-size:0; line-height:0;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr><td width="12" height="12" bgcolor="#15803d" style="width:12px; height:12px; background-color:#15803d; border-radius:3px; font-size:0; line-height:0;">&nbsp;</td></tr>
                    </table>
                  </td>
                  <td valign="middle" style="padding-left:10px; font-size:17px; line-height:22px; font-weight:700; color:#09090b; letter-spacing:-0.2px;">TreeMapper</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Card -->
          <tr>
            <td style="background-color:#ffffff; border:1px solid #e4e4e7; border-radius:12px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

                <tr>
                  <td style="height:4px; background-color:#15803d; border-radius:12px 12px 0 0; font-size:0; line-height:0;">&nbsp;</td>
                </tr>

                <!-- Heading -->
                <tr>
                  <td class="px" style="padding:36px 40px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                    <p style="margin:0 0 12px; font-size:12px; font-weight:600; letter-spacing:1px; text-transform:uppercase; color:#15803d;">Admin update</p>
                    <h1 class="h1" style="margin:0 0 12px; font-size:26px; line-height:34px; font-weight:700; color:#09090b; letter-spacing:-0.4px;">{{heading}}</h1>
                    <p style="margin:0; font-size:16px; line-height:26px; color:#3f3f46;">{{intro}}</p>
                  </td>
                </tr>

                {{#each sections}}
                <!-- Section -->
                <tr>
                  <td class="px" style="padding:28px 40px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                    <p style="margin:0 0 10px; font-size:15px; font-weight:600; color:#09090b;">{{title}}</p>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e4e4e7; border-radius:8px;">
                      {{#each items}}
                      <tr>
                        <td valign="top" style="padding:14px 20px;{{#unless @last}} border-bottom:1px solid #e4e4e7;{{/unless}}">
                          <p style="margin:0 0 4px; font-size:15px; line-height:22px; font-weight:600; color:#09090b; word-break:break-word;">{{title}}</p>
                          <p style="margin:0; font-size:14px; line-height:21px; color:#52525b;">{{detail}}</p>
                        </td>
                        {{#if url}}
                        <td valign="middle" align="right" style="padding:14px 20px 14px 0; white-space:nowrap;{{#unless @last}} border-bottom:1px solid #e4e4e7;{{/unless}}">
                          <a href="{{url}}" target="_blank" style="font-size:14px; font-weight:600; color:#15803d; text-decoration:none;">{{../linkText}} &rarr;</a>
                        </td>
                        {{/if}}
                      </tr>
                      {{/each}}
                    </table>
                    {{#if more}}
                    <p style="margin:8px 0 0; font-size:13px; line-height:20px; color:#71717a;">{{more}}</p>
                    {{/if}}
                  </td>
                </tr>
                {{/each}}

                <!-- Why you got this -->
                <tr>
                  <td class="px" style="padding:32px 40px 36px; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr><td style="border-top:1px solid #e4e4e7; font-size:0; line-height:0; height:1px;">&nbsp;</td></tr>
                    </table>
                    <p style="margin:24px 0 0; font-size:13px; line-height:20px; color:#71717a;">
                      You get this email because your address is on the TreeMapper admin notification list. To stop it, ask the TreeMapper team to remove you.
                    </p>
                  </td>
                </tr>

              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="px" align="center" style="padding:24px 24px 0; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size:12px; line-height:18px; color:#a1a1aa;">
              TreeMapper is part of ForestCloud by Plant-for-the-Planet.<br>
              This email was sent automatically. Replies are not read.
            </td>
          </tr>

        </table>

      </td>
    </tr>
  </table>
</body>
</html>`
