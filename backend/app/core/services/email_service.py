import resend

from app.core.config import Settings
from app.core.logging import get_logger

logger = get_logger(__name__)

_LATIN_LOCKUP_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -93 463.4 114" '
    'width="130" height="32" role="img" aria-label="makth">'
    '<g transform="translate(0,-91) scale(1.71875)">'
    '<rect x="12" y="11" width="16" height="34" rx="6.5" fill="#1E1A16"/>'
    '<rect x="36" y="19" width="16" height="34" rx="6.5" fill="#A9651F"/>'
    '</g>'
    '<path fill="#1E1A16" d="M166.6 -54.5Q174.6 -54.5 178.4 -50.7Q181.3 -47.7 182.7 -43.5'
    'Q183.9 -45.7 186.2 -48.2Q188.7 -50.8 192.25 -52.65Q195.8 -54.5 200.2 -54.5'
    'Q207.4 -54.5 211.15 -51.4Q214.9 -48.3 216.3 -43.15Q217.7 -38.0 217.7 -31.7V-6.1'
    'Q217.7 -3.5 216.0 -1.75Q214.3 0.0 211.7 0.0Q209.1 0.0 207.4 -1.75Q205.7 -3.5 205.7 -6.1'
    'V-31.7Q205.7 -35.0 204.9 -37.65Q204.1 -40.3 202.0 -41.9Q199.9 -43.5 196.0 -43.5'
    'Q192.2 -43.5 189.5 -41.9Q186.8 -40.3 185.45 -37.65Q184.1 -35.0 184.1 -31.7V-6.1'
    'Q184.1 -3.5 182.4 -1.75Q180.7 0.0 178.1 0.0Q175.5 0.0 173.8 -1.75Q172.1 -3.5 172.1 -6.1'
    'V-31.7Q172.1 -35.0 171.3 -37.65Q170.5 -40.3 168.4 -41.9Q166.3 -43.5 162.4 -43.5'
    'Q158.6 -43.5 155.9 -41.9Q153.2 -40.3 151.85 -37.65Q150.5 -35.0 150.5 -31.7V-6.1'
    'Q150.5 -3.5 148.8 -1.75Q147.1 0.0 144.5 0.0Q141.9 0.0 140.2 -1.75Q138.5 -3.5 138.5 -6.1'
    'V-47.4Q138.5 -50.0 140.2 -51.75Q141.9 -53.5 144.5 -53.5Q147.1 -53.5 148.8 -51.75'
    'Q150.5 -50.0 150.5 -47.4V-45.8Q151.0 -46.4 151.5 -47.1Q153.1 -49.0 155.4 -50.7'
    'Q157.7 -52.4 160.5 -53.45Q163.3 -54.5 166.6 -54.5Z M278.5 -54.5Q281.1 -54.5 282.8 -52.8'
    'Q284.5 -51.1 284.5 -48.4V-6.1Q284.5 -3.5 282.8 -1.75Q281.1 0.0 278.5 0.0Q275.9 0.0 274.2 -1.8'
    'Q272.5 -3.5 272.5 -6.0Q271.3 -4.6 269.5 -3.3Q267.1 -1.5 263.85 -0.25Q260.6 1.0 256.8 1.0'
    'Q249.9 1.0 244.3 -2.55Q238.7 -6.1 235.45 -12.35Q232.2 -18.6 232.2 -26.7Q232.2 -34.9 235.45 -41.15'
    'Q238.7 -47.4 244.2 -50.95Q249.7 -54.5 256.4 -54.5Q260.7 -54.5 264.3 -53.2Q267.9 -51.9 270.6 -49.9'
    'Q271.6 -49.1 272.5 -48.3V-48.4Q272.5 -51.0 274.2 -52.75Q275.9 -54.5 278.5 -54.5Z'
    'M258.3 -10.0Q262.7 -10.0 266.0 -12.2Q269.3 -14.4 271.15 -18.2Q273.0 -22.0 273.0 -26.7'
    'Q273.0 -31.5 271.15 -35.3Q269.3 -39.1 266.0 -41.3Q262.7 -43.5 258.3 -43.5Q254.0 -43.5 250.7 -41.3'
    'Q247.4 -39.1 245.55 -35.3Q243.7 -31.5 243.7 -26.7Q243.7 -22.0 245.55 -18.2Q247.4 -14.4 250.7 -12.2'
    'Q254.0 -10.0 258.3 -10.0Z M308.5 0.0Q305.9 0.0 304.2 -1.75Q302.5 -3.5 302.5 -6.1V-67.9'
    'Q302.5 -70.5 304.2 -72.25Q305.9 -74.0 308.5 -74.0Q311.1 -74.0 312.8 -72.25Q314.5 -70.5 314.5 -67.9'
    'V-30.9L335.9 -51.6Q337.8 -53.5 340.3 -53.5Q342.6 -53.5 344.3 -51.6Q346.0 -49.7 346.0 -47.9'
    'Q346.0 -45.5 343.6 -43.4L328.5 -29.5L346.0 -10.5Q347.9 -8.5 347.9 -6.0Q347.9 -3.4 345.85 -1.75'
    'Q343.8 -0.1 341.8 -0.1Q339.2 -0.1 337.4 -2.1L319.4 -21.1L314.5 -16.6V-6.1Q314.5 -3.5 312.8 -1.75'
    'Q311.1 0.0 308.5 0.0Z M363.0 -52.5H367.6V-58.9Q367.6 -61.5 369.35 -63.25Q371.1 -65.0 373.7 -65.0'
    'Q376.3 -65.0 377.95 -63.25Q379.6 -61.5 379.6 -58.9V-52.5H386.7Q389.1 -52.5 390.7 -50.9'
    'Q392.3 -49.3 392.3 -46.9Q392.3 -44.6 390.7 -43.05Q389.1 -41.5 386.7 -41.5H379.6V-14.4'
    'Q379.6 -13.0 380.15 -12.1Q380.7 -11.2 381.65 -10.8Q382.6 -10.4 383.7 -10.4Q384.9 -10.4 385.9 -10.85'
    'Q386.9 -11.3 388.2 -11.3Q389.6 -11.3 390.75 -10.0Q391.9 -8.7 391.9 -6.4Q391.9 -3.6 388.85 -1.8'
    'Q385.8 0.0 382.3 0.0Q380.2 0.0 377.65 -0.35Q375.1 -0.7 372.85 -2.05Q370.6 -3.4 369.1 -6.2'
    'Q367.6 -9.0 367.6 -13.9V-41.5H363.0Q360.6 -41.5 359.0 -43.1Q357.4 -44.7 357.4 -47.1'
    'Q357.4 -49.4 359.0 -50.95Q360.6 -52.5 363.0 -52.5Z M435.4 -54.5Q442.6 -54.5 446.35 -51.4'
    'Q450.1 -48.3 451.5 -43.15Q452.9 -38.0 452.9 -31.7V-6.1Q452.9 -3.5 451.2 -1.75Q449.5 0.0 446.9 0.0'
    'Q444.3 0.0 442.6 -1.75Q440.9 -3.5 440.9 -6.1V-31.7Q440.9 -35.0 440.1 -37.65Q439.3 -40.3 437.2 -41.9'
    'Q435.1 -43.5 431.2 -43.5Q427.4 -43.5 424.7 -41.9Q422.0 -40.3 420.65 -37.65Q419.3 -35.0 419.3 -31.7'
    'V-6.1Q419.3 -3.5 417.6 -1.75Q415.9 0.0 413.3 0.0Q410.7 0.0 409.0 -1.75Q407.3 -3.5 407.3 -6.1V-67.9'
    'Q407.3 -70.5 409.0 -72.25Q410.7 -74.0 413.3 -74.0Q415.9 -74.0 417.6 -72.25Q419.3 -70.5 419.3 -67.9'
    'V-45.8Q419.8 -46.4 420.3 -47.1Q421.9 -49.0 424.2 -50.7Q426.5 -52.4 429.3 -53.45'
    'Q432.1 -54.5 435.4 -54.5Z"/></svg>'
)

_PERSIAN_LOCKUP_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -93 392.7 114" '
    'width="124" height="36" role="img" aria-label="مکث">'
    '<g transform="translate(388.7,-91) scale(-1.71875,1.71875)">'
    '<rect x="12" y="11" width="16" height="34" rx="6.5" fill="#1E1A16"/>'
    '<rect x="36" y="19" width="16" height="34" rx="6.5" fill="#A9651F"/>'
    '</g>'
    '<path fill="#1E1A16" transform="translate(-6.7,1.7)" d="M48.875 1.84Q33.58 1.84 24.265 -1.6675'
    'Q14.95 -5.175 10.81 -11.73Q6.67 -18.285 6.67 -27.255Q6.67 -34.73 8.625 -38.3525'
    'Q10.58 -41.975 14.145 -41.975Q15.87 -41.975 17.25 -41.5725Q18.63 -41.17 19.435 -40.595'
    'Q18.86 -38.065 18.4575 -35.4775Q18.055 -32.89 18.055 -29.9Q18.055 -22.655 21.62 -18.2275'
    'Q25.185 -13.8 32.315 -11.845Q39.445 -9.89 50.025 -9.89Q58.765 -9.89 65.55 -11.385'
    'Q72.335 -12.88 77.05 -15.0075Q81.765 -17.135 84.065 -19.09L81.19 -12.42L81.65 -36.225'
    'Q82.455 -36.57 83.7775 -36.915Q85.1 -37.26 86.595 -37.26Q88.895 -37.26 90.3325 -36.11'
    'Q91.77 -34.96 91.885 -32.545L92.115 -21.735Q92.345 -16.445 95.335 -14.145'
    'Q98.325 -11.845 104.42 -11.845H105.455V0.0H104.075Q95.335 0.0 90.16 -3.0475'
    'Q84.985 -6.095 84.065 -12.305L88.78 -10.235Q85.33 -6.9 79.465 -4.14Q73.6 -1.38 65.8375 0.23'
    'Q58.075 1.84 48.875 1.84ZM105.455 0.0V-11.845Q106.145 -10.81 106.5475 -9.3725'
    'Q106.95 -7.935 106.95 -5.98Q106.95 -3.91 106.49 -2.415Q106.03 -0.92 105.455 0.0Z'
    'M51.75 -60.95Q48.875 -60.95 47.2075 -62.6175Q45.54 -64.285 45.54 -67.16Q45.54 -69.92 47.2075 -71.645'
    'Q48.875 -73.37 51.75 -73.37Q54.51 -73.37 56.1775 -71.645Q57.845 -69.92 57.845 -67.16'
    'Q57.845 -64.285 56.1775 -62.6175Q54.51 -60.95 51.75 -60.95ZM43.125 -45.885Q40.25 -45.885 38.525 -47.6675'
    'Q36.8 -49.45 36.8 -52.325Q36.8 -55.315 38.525 -57.04Q40.25 -58.765 43.125 -58.765'
    'Q46.115 -58.765 47.84 -57.04Q49.565 -55.315 49.565 -52.325Q49.565 -49.45 47.84 -47.6675'
    'Q46.115 -45.885 43.125 -45.885ZM60.26 -45.885Q57.27 -45.885 55.545 -47.6675Q53.82 -49.45 53.82 -52.325'
    'Q53.82 -55.315 55.545 -57.04Q57.27 -58.765 60.26 -58.765Q63.25 -58.765 64.975 -57.04'
    'Q66.7 -55.315 66.7 -52.325Q66.7 -49.45 64.975 -47.6675Q63.25 -45.885 60.26 -45.885Z'
    'M103.615 -11.845H128.57V0.0H103.615ZM128.57 0.0V-11.845Q129.26 -10.81 129.6625 -9.3725'
    'Q130.065 -7.935 130.065 -5.98Q130.065 -3.91 129.605 -2.415Q129.145 -0.92 128.57 0.0Z'
    'M126.73 -11.845H151.685V0.0H126.73ZM151.685 0.0V-11.845Q152.375 -10.81 152.7775 -9.3725'
    'Q153.18 -7.935 153.18 -5.98Q153.18 -3.91 152.72 -2.415Q152.26 -0.92 151.685 0.0Z'
    'M183.655 -14.72Q181.01 -8.05 173.42 -4.025Q165.83 0.0 155.365 0.0H149.845V-11.845H154.33'
    'Q163.185 -11.845 169.165 -14.5475Q175.145 -17.25 177.33 -21.505ZM198.145 0.0'
    'Q194.465 0.0 191.475 -1.2075Q188.485 -2.415 185.7825 -5.06Q183.08 -7.705 180.32 -12.075'
    'L178.595 -13.8Q177.215 -16.33 174.455 -20.5275Q171.695 -24.725 168.1875 -29.7275'
    'Q164.68 -34.73 161.23 -39.5025Q157.78 -44.275 155.02 -47.955Q154.56 -49.22 154.3875 -50.5425'
    'Q154.215 -51.865 154.215 -53.36Q154.215 -54.51 154.445 -55.89Q154.675 -57.27 155.135 -58.765'
    'L192.51 -76.245Q193.545 -76.705 194.7525 -76.9925Q195.96 -77.28 196.995 -77.28'
    'Q199.065 -77.28 200.3875 -76.3025Q201.71 -75.325 202.4575 -73.5425Q203.205 -71.76 203.435 -69.23'
    'L162.61 -50.6L164.105 -54.395Q167.9 -49.45 171.4075 -44.505Q174.915 -39.56 178.0775 -34.96'
    'Q181.24 -30.36 183.655 -26.795Q186.07 -23.23 187.45 -21.045Q190.095 -17.365 191.82 -15.295'
    'Q193.545 -13.225 195.2125 -12.535Q196.88 -11.845 199.065 -11.845H202.17V0.0Z'
    'M202.17 -0.115V-11.96Q202.86 -10.925 203.2625 -9.4875Q203.665 -8.05 203.665 -5.98'
    'Q203.665 -4.025 203.205 -2.4725Q202.745 -0.92 202.17 -0.115Z M200.445 0.0V-11.96H201.71'
    'Q204.93 -11.96 207.1725 -13.3975Q209.415 -14.835 211.025 -17.0775Q212.635 -19.32 213.785 -21.735'
    'Q217.12 -28.98 220.8575 -33.7525Q224.595 -38.525 228.85 -40.94Q233.105 -43.355 238.28 -43.355'
    'Q244.72 -43.355 249.435 -40.135Q254.15 -36.915 256.7375 -31.28Q259.325 -25.645 259.325 -18.515'
    'Q259.325 -9.545 253.69 -4.83Q248.055 -0.115 239.43 -0.115Q234.485 -0.115 230.1725 -1.4375'
    'Q225.86 -2.76 222.525 -5.3475Q219.19 -7.935 217.35 -11.385L219.535 -10.58'
    'Q217.005 -6.095 212.75 -3.105Q208.495 -0.115 201.825 0.0ZM239.315 -11.385'
    'Q243.34 -11.385 246.1 -13.455Q248.86 -15.525 248.86 -19.205Q248.86 -22.425 247.7675 -25.3'
    'Q246.675 -28.175 244.375 -30.0725Q242.075 -31.97 238.28 -31.97Q233.565 -31.97 230.115 -28.1175'
    'Q226.665 -24.265 224.25 -18.515Q226.78 -15.295 230.7475 -13.34Q234.715 -11.385 239.315 -11.385Z"/></svg>'
)


def build_verification_email(verification_link: str, language: str = "en") -> tuple[str, str]:
    """Build localized subject and HTML body for the verification email."""
    if language == "fa":
        subject = "خوش اومدی به مکث — ایمیلت رو تأیید کن"
        html = f"""<!doctype html>
<html lang="fa" dir="rtl">
<body style="margin:0;padding:0;background:#F5F0E6;">
<table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" width="100%" style="background:#F5F0E6;font-family:Vazirmatn,Tahoma,Arial,sans-serif;">
  <tr>
    <td align="center" style="padding:48px 16px;">
      <table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" width="480" style="background:#EDE6D8;border-radius:12px;padding:40px 32px;text-align:right;">
        <tr>
          <td style="padding-bottom:8px;text-align:center;">
            {_PERSIAN_LOCKUP_SVG}
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:24px;text-align:center;border-bottom:1px solid rgba(30,26,22,0.12);">
            <span style="font-size:13px;color:#5E554A;">یه جای خصوصی برای فکر کردن روی کاغذ</span>
          </td>
        </tr>
        <tr>
          <td style="padding-top:24px;">
            <p style="margin:0 0 14px;font-size:16px;color:#1E1A16;line-height:1.85;">سلام،</p>
            <p style="margin:0 0 14px;font-size:16px;color:#1E1A16;line-height:1.85;">
              فقط یه قدم تا یه جای ساکت و خصوصی برای خودت مونده.
            </p>
            <p style="margin:0 0 24px;font-size:16px;color:#1E1A16;line-height:1.85;">
              برای تأیید ایمیلت و باز کردن دفترت، روی دکمه‌ی زیر کلیک کن:
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
              <tr>
                <td align="center" style="padding:0 0 24px;">
                  <a href="{verification_link}" style="display:inline-block;padding:12px 28px;background:#1E1A16;color:#F5F0E6;font-size:15px;font-weight:500;text-decoration:none;border-radius:8px;">
                    تأیید ایمیل
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 20px;font-size:13px;color:#5E554A;line-height:1.85;">
              این لینک تا ۲۴ ساعت اعتبار داره. اگه تو این حساب رو نساختی، می‌تونی این ایمیل رو نادیده بگیری.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding-top:18px;border-top:1px solid rgba(30,26,22,0.12);text-align:center;">
            <p style="margin:0;font-size:13px;color:#5E554A;">
              مکث — یه لحظه وایسادن؛ یه نفس بین دو جمله
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>"""
        return subject, html

    subject = "Welcome to makth — verify your email"
    html = f"""<!doctype html>
<html lang="en" dir="ltr">
<body style="margin:0;padding:0;background:#F5F0E6;">
<table role="presentation" dir="ltr" cellpadding="0" cellspacing="0" width="100%" style="background:#F5F0E6;font-family:'Instrument Sans',system-ui,sans-serif;">
  <tr>
    <td align="center" style="padding:48px 16px;">
      <table role="presentation" dir="ltr" cellpadding="0" cellspacing="0" width="480" style="background:#EDE6D8;border-radius:12px;padding:40px 32px;text-align:left;">
        <tr>
          <td style="padding-bottom:8px;text-align:center;">
            {_LATIN_LOCKUP_SVG}
          </td>
        </tr>
        <tr>
          <td style="padding-bottom:24px;text-align:center;border-bottom:1px solid rgba(30,26,22,0.12);">
            <span style="font-size:13px;color:#5E554A;">A private place to think on paper.</span>
          </td>
        </tr>
        <tr>
          <td style="padding-top:24px;">
            <p style="margin:0 0 14px;font-size:16px;color:#1E1A16;line-height:1.6;">Hello,</p>
            <p style="margin:0 0 14px;font-size:16px;color:#1E1A16;line-height:1.6;">
              You're one step away from a quiet place that's all yours.
            </p>
            <p style="margin:0 0 24px;font-size:16px;color:#1E1A16;line-height:1.6;">
              Click the button below to verify your email and open your journal:
            </p>
            <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
              <tr>
                <td align="center" style="padding:0 0 24px;">
                  <a href="{verification_link}" style="display:inline-block;padding:12px 28px;background:#1E1A16;color:#F5F0E6;font-size:15px;font-weight:500;text-decoration:none;border-radius:8px;">
                    Verify email
                  </a>
                </td>
              </tr>
            </table>
            <p style="margin:0 0 20px;font-size:13px;color:#5E554A;line-height:1.6;">
              This link works for 24 hours. If you didn't create an account, you can safely ignore this email.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding-top:18px;border-top:1px solid rgba(30,26,22,0.12);text-align:center;">
            <p style="margin:0;font-size:13px;color:#5E554A;">
              <b>makth</b> (<span lang="fa">مکث</span>): Persian for <i>pause</i>.
            </p>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>"""
    return subject, html


class EmailService:
    def __init__(self, settings: Settings):
        self.from_email = settings.from_email
        self.verification_url_base = settings.verification_url_base
        if settings.resend_api_key:
            resend.api_key = settings.resend_api_key

    def send_verification_email(self, to_email: str, token: str, language: str = "en") -> None:
        verification_link = f"{self.verification_url_base}{token}"
        subject, html = build_verification_email(verification_link, language=language)
        try:
            params: resend.Emails.SendParams = {
                "from": self.from_email,
                "to": [to_email],
                "subject": subject,
                "html": html,
            }
            resend.Emails.send(params)
            logger.info("verification_email_sent", email=to_email, language=language)
        except Exception as e:
            logger.error("verification_email_failed", email=to_email, language=language, error=str(e))
