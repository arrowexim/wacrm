export const metadata = { title: 'Privacy Policy' }

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="text-sm text-muted-foreground">Last updated: 19 December 2026</p>
      <p>
        OrchidBird (orchidbird.com) is a customer-relationship and marketing app for businesses, operated by ARROW EXIM, Chennai, India
        (“we”). This policy explains what we collect, why, and the choices you have.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account data:</b> your name, email address and the business details you enter when you sign up.</li>
        <li><b>Business data you add:</b> contacts, conversations, products, orders, invoices, posts and files you upload.</li>
        <li>
          <b>Connected accounts:</b> when you connect a network (for example Facebook, Instagram, Threads, LinkedIn, Pinterest, Google
          Business Profile or TikTok), we receive an access token and basic profile details such as your account name, ID, Pages,
          boards or business locations. We do not receive your password.
        </li>
        <li><b>Technical data:</b> logs needed to run and secure the service (IP address, browser type, error reports).</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To run the features you use: storing your records, sending the messages and posts you create or schedule, and showing their results.</li>
        <li>Connected-account tokens are used only to do what you ask in the app, such as publishing a post you created to the account you connected, reading the list of your Pages, boards or locations, or checking a post’s status.</li>
        <li>To keep the service secure, fix problems and send you important notices about your account.</li>
      </ul>
      <p>We do not sell your data, use it for advertising profiles, or share it with third parties except the service providers that host and run OrchidBird (for example our database and hosting providers) and the networks you choose to post to.</p>

      <h2>WhatsApp, Facebook, Instagram and Messenger (Meta)</h2>
      <ul>
        <li><b>Connecting:</b> when you connect WhatsApp, a Facebook Page, an Instagram account or Messenger through Meta’s own sign-in, Meta gives us an access token and the IDs and names of the business accounts, phone numbers, Pages or Instagram accounts you choose. We never see your Facebook password.</li>
        <li><b>Messages:</b> we receive and store the messages your customers send to your business number, Page or Instagram account, and the replies, templates and media you send from OrchidBird, so you can read and answer them in one inbox.</li>
        <li><b>Your customers’ details:</b> the name, phone number or profile ID Meta shares with a message, saved as a contact in your account. Your business controls this data; we process it only for you.</li>
        <li><b>Use:</b> only to show, send and organise your conversations, posts and comments, and their delivery status. We do not use Meta data for advertising, sell it, or share it with anyone else.</li>
        <li><b>Permissions we ask for:</b> whatsapp_business_management, whatsapp_business_messaging, business_management, pages_show_list, pages_manage_posts, pages_messaging, pages_read_engagement, instagram_basic, instagram_manage_messages and instagram_content_publish, each only for the feature you turn on.</li>
      </ul>

      <h2>Google user data</h2>
      <p>
        OrchidBird’s use and transfer of information received from Google APIs adheres to the{' '}
        <a className="underline" href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.
        We use the Google Business Profile permission only to list your business locations and publish the posts you create.
      </p>

      <h2>YouTube API Services</h2>
      <p>
        OrchidBird uses <b>YouTube API Services</b> to let a business upload its own videos to its own YouTube channel. By connecting YouTube in
        OrchidBird you agree to be bound by the{' '}
        <a className="underline" href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>, and Google’s handling of your data is
        described in the <a className="underline" href="http://www.google.com/policies/privacy">Google Privacy Policy</a>.
      </p>
      <ul>
        <li><b>What we access:</b> with your permission (Google sign-in, scopes youtube.upload and youtube.readonly) we read your channel’s ID and name, and upload the videos you choose in OrchidBird with the title, description, visibility and audience you set.</li>
        <li><b>What we store:</b> an encrypted Google refresh token, your Google email, your channel ID and name, and the IDs/links of videos uploaded through OrchidBird. We do not download, store or display other people’s YouTube content.</li>
        <li><b>Sharing:</b> we do not share YouTube data with anyone. It is only used to show you which channel is connected and the results of your uploads.</li>
        <li><b>Deleting:</b> click Disconnect in Social → Settings → YouTube to delete the stored token and channel details at once. You can also revoke OrchidBird’s access at any time at{' '}
          <a className="underline" href="https://security.google.com/settings/security/permissions">Google security settings</a>; after you revoke access or ask us (hello@orchidbird.com), we delete the remaining YouTube data within 7 days.</li>
        <li><b>Cookies:</b> OrchidBird uses only the cookies needed to keep you signed in; it places no advertising cookies on your device.</li>
      </ul>

      <h2>TikTok data</h2>
      <p>
        When you connect TikTok we receive your TikTok display name and ID and an access token. We use them only to send the videos or
        photos you choose to your TikTok account (to your TikTok inbox or as a post, as you set in the app) and to check whether the post finished.
      </p>

      <h2>Storage and security</h2>
      <p>
        Data is stored with our hosting and database providers. Access tokens and secrets are encrypted (AES-256). Access inside a business
        account is limited by role.
      </p>

      <h2>Keeping data</h2>
      <p>
        We keep your data while your account is active. Messages and contacts stay in your account until you or your business deletes them.
      </p>

      <h2 id="delete">How to delete your data</h2>
      <ol>
        <li><b>Disconnect one network:</b> in OrchidBird open Settings → WhatsApp, or Social → Settings, and click Disconnect. Its access token is deleted at once.</li>
        <li><b>Remove OrchidBird from Facebook:</b> on Facebook go to Settings &amp; privacy → Settings → Apps and websites, find OrchidBird and click Remove. We then stop receiving your data.</li>
        <li><b>Delete everything:</b> email <a className="underline" href="mailto:hello@orchidbird.com?subject=Delete%20my%20data">hello@orchidbird.com</a> with the subject “Delete my data” from the email you sign in with (or your Facebook name if you only used Facebook sign-in). We confirm by email and delete your account, contacts, messages and tokens within 30 days.</li>
        <li><b>A customer of a business:</b> if you messaged a business that uses OrchidBird, ask that business to delete your chat, or email us and we will pass it on and help.</li>
      </ol>
      <p>We may keep invoices or records the law requires, and backups are cleared within 30 days.</p>

      <h2>Your rights</h2>
      <p>You can ask to see, correct, export or delete your personal data by emailing hello@orchidbird.com.</p>

      <h2>Children</h2>
      <p>OrchidBird is a business tool and is not meant for anyone under 18.</p>

      <h2>Changes</h2>
      <p>We will post any changes on this page and update the date above.</p>

      <h2>Contact</h2>
      <p>ARROW EXIM, #356/10, Boopathy Nagar, Industrial Estate, Keelkattalai, Chennai 600117, India · hello@orchidbird.com · +91 98841 11108</p>
    </>
  )
}
