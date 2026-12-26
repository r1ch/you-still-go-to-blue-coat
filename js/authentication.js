// Google sign-in. The ID token goes to the API, which checks it and works out who is asking.
const Session = {
	token: false,
	claims: false,
	waiting: [],
	listeners: [],
	valid(){
		return !!this.token && this.claims.exp * 1000 > Date.now() + 30*1000
	},
	// Calls back now if signed in, and on every later sign-in
	onSignIn(listener){
		this.listeners.push(listener)
		if(this.valid()) listener(this.claims)
	},
	clear(){
		this.token = this.claims = false
	},
	// Resolves with a current token, asking to sign in if there isn't one
	getToken(){
		if(this.valid()) return Promise.resolve(this.token)
		return new Promise(resolve=>{
			this.waiting.push(resolve)
			google.accounts.id.prompt()
		})
	}
}

function parseJwt (token) {
	const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
	const bytes = Uint8Array.from(atob(base64), c=>c.charCodeAt(0))
	return JSON.parse(new TextDecoder().decode(bytes))
}

function authenticationCallback({credential}) {
	Session.token = credential
	Session.claims = parseJwt(credential)
	Session.waiting.splice(0).forEach(resolve=>resolve(credential))
	Session.listeners.forEach(listener=>listener(Session.claims))
}

google.accounts.id.initialize({client_id: config.googleClientId, callback: authenticationCallback})

function apiRequest(method,path,data){
	const request = headers=>axios({
		method: method,
		baseURL: window.config.apiGatewayUrl,
		url: `${window.config.apiGatewayPath}${path}`,
		headers: headers,
		data: data
	})
	if(method == 'GET') return request({})
	return Session.getToken()
	.then(token=>request({Authorization: `Bearer ${token}`}))
	.catch(error=>{
		if(error.response && error.response.status == 401) Session.clear()
		throw error
	})
}
