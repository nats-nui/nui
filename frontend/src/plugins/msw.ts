// start MSW (mock service worler)

//const { getAppUrl } = require('stores/user/utils')

// Service workers require HTTP(S); the desktop app uses Wails' custom scheme.
if (process.env.NODE_ENV === 'development' && import.meta.env.VITE_TARGET !== 'desktop' && import.meta.env.VITE_API_MOCK === 'true') {
	const { worker } = await import(`../mocks/ajax/browser`)
	worker.start()

	// worker.start({
	// 	serviceWorker: {
	// 		url: getAppUrl('mockServiceWorker.js'),
	// 	},
	// })

	// // used in cypres
	// window.getStoreAuth = ()=>{
	// 	const { getStoreAuth } = require('../store/auth')
	// 	return getStoreAuth();
	// }
}
