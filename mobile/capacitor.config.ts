import type { CapacitorConfig } from '@capacitor/cli'

// Sellora Android app. The app opens the live CRM's phone screens, so
// every CRM update reaches the app without a new store release.
const config: CapacitorConfig = {
  appId: 'com.arrowexim.sellora',
  appName: 'Sellora',
  webDir: 'www',
  server: {
    url: 'https://crm.arrowexim.com/app',
    androidScheme: 'https',
    allowNavigation: ['crm.arrowexim.com'],
  },
  android: {
    // Lets the CRM send app users to the phone home screen after login.
    appendUserAgent: 'ArrowEximApp SelloraApp',
    backgroundColor: '#0b0b10',
  },
}

export default config
