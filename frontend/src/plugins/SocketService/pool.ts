import { debounce } from "@/utils/time";
import { docsSo, utils } from "@priolo/jack";
import { SocketService, SS_EVENTS } from ".";
import { EventMessage } from "@/utils/EventEmitter";



class SocketPool {

	sockets: { [key: string]: SocketService } = {}

	getById(key: string) {
		return this.sockets[key]
	}

	/** cerca oppure crea una connessione e gli affibbbia questo ID */
	async getOrCreate(key: string, cnnId: string): Promise<SocketService | undefined> {
		const ss = this.getOrConnect(key, cnnId)
		if (ss) await this.waitForConnection(ss)
		return ss
	}

	getOrConnect(key: string, cnnId: string): SocketService | undefined {
		if (!key || !cnnId) return
		debounce(`ss::destroy::${key}`)
		let ss = this.getById(key)
		if (!ss) {
			ss = new SocketService({}, id => {
				const sharedKey = `global::${id}`
				return key === sharedKey || !this.getById(sharedKey)
			})
			this.sockets[key] = ss
			ss.connect(cnnId)
		}
		return ss
	}

	/** Wait for the WebSocket connection to be established */
	private async waitForConnection(ss: SocketService): Promise<void> {
		return new Promise((resolve, reject) => {
			// If already connected, resolve immediately
			if (ss.websocket && ss.websocket.readyState === WebSocket.OPEN) {
				resolve()
				return
			}

			// Set up timeout to avoid waiting indefinitely
			const timeout = setTimeout(() => {
				ss.emitter.off(SS_EVENTS.WS_CONNECTION, onConnectionChange)
				reject(new Error("WebSocket connection timeout"))
			}, 10000) // 10 seconds timeout

			const onConnectionChange = (msg: EventMessage) => {
				const readyState = msg.payload as number
				if (readyState === WebSocket.OPEN) {
					clearTimeout(timeout)
					resolve()
				} else if (readyState === WebSocket.CLOSED) {
					clearTimeout(timeout)
					reject(new Error("WebSocket connection failed"))
				}
			}

			// Listen for connection state changes
			ss.emitter.once(SS_EVENTS.WS_CONNECTION, onConnectionChange)
		})
	}

	destroy(key: string, { shared = true, delay = 2000 } = {}) {
		const ss = this.getById(key)
		if (!ss) return
		debounce(`ss::destroy::${key}`, () => {
			const inUse = !!utils.forEachViews(
				docsSo.getAllCards(),
				view => view.state["connectionId"] == ss.cnnId || view.state["connection"]?.id == ss.cnnId,
			)
			if (!shared || !inUse) this.destroyForce(key, !inUse)
		}, delay)
	}
	/** forza la chiusura, utile per quando c'e' una modifica */
	destroyForce(key: string, resetStatus = true) {
		if (!key) return
		const ss = this.getById(key)
		if (!ss) return
		debounce(`ss::destroy::${key}`)
		ss.disconnect(resetStatus)
		delete this.sockets[key]
	}

	/** chiude tutte le connessioni */
	closeAll() {
		Object.keys(this.sockets).forEach(key => {
			const ss = this.getById(key)
			ss.disconnect()
		})
	}
	/** prova a riconnettersi sulle connessioni chiuse */
	connectAll() {
		Object.keys(this.sockets).forEach(key => {
			const ss = this.getById(key)
			ss.connect()
		})
	}

}

export const socketPool = new SocketPool()
