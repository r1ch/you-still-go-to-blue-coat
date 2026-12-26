window.config = {
    googleClientId: Array.from(document.getElementsByTagName('meta')).find(meta=>meta.name=='google-signin-client_id').content,
    apiGatewayUrl : "https://xyrm1h5e1h.execute-api.eu-west-1.amazonaws.com",
    apiGatewayPath : "/prod"
}
