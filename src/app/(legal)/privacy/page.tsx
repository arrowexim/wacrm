export const metadata = { title: 'Privacy Policy' }

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p className="text-sm text-muted-foreground">Last updated: 10 December 2026</p>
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

      <h2 id="delete">Keeping and deleting data</h2>
      <p>
        We keep your data while your account is active. You can disconnect any network at any time in Social → Settings, which deletes its
        tokens. You can also revoke access from the network’s own settings. To delete your account and data, email hello@orchidbird.com and we will
        do so within 30 days, unless the law requires us to keep certain records.
      </p>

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
