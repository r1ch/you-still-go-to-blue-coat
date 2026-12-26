// Google sign-in. The ID token goes to the API, which checks it and works out who is asking.
import { GOOGLE_CLIENT_ID, GOOGLE_SCRIPT } from 'ysgtb/config'

const parseJwt = token => {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(base64), c => c.charCodeAt(0))))
}

const listeners = []
let token = null
let expires = 0
let loading = null

const signedIn = ({ credential }) => {
    token = credential
    expires = parseJwt(credential).exp * 1000
    listeners.forEach(listener => listener())
}

const loadGoogle = () => loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = GOOGLE_SCRIPT
    script.onload = () => {
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: signedIn })
        resolve(google.accounts.id)
    }
    script.onerror = () => {
        loading = null
        script.remove()
        reject(new Error('Google sign-in did not load'))
    }
    document.head.append(script)
})

export const session = {
    // A token that will last long enough to use, or null
    token: () => token && expires > Date.now() + 30e3 ? token : null,
    clear: () => { token = null },
    onSignIn: listener => listeners.push(listener),
    // The button always works; the prompt is quicker, but Google hides it for a while once dismissed
    async offer(element) {
        const id = await loadGoogle()
        id.renderButton(element, { theme: 'outline', size: 'large', text: 'signin_with' })
        id.prompt()
    }
}
