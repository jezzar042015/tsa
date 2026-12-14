// Fonts are bundled (not loaded from Google Fonts) so the app looks right offline.
import '@fontsource-variable/inter'
import '@fontsource/space-grotesk/500.css'
import '@fontsource/space-grotesk/600.css'
import '@fontsource/space-grotesk/700.css'
import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'

import App from './app/App.vue'
import router from './app/router'
import { useAppStore } from './stores/app'

const app = createApp(App)

const pinia = createPinia()
app.use(pinia)
app.use(router)

app.mount('#app')

// Ask once per run that the browser keep our IndexedDB data.
const appStore = useAppStore(pinia)
void appStore.initStorage()
void appStore.loadSettings()
