import strApi from "@/api/streams"
import { buildMessageDetail } from "@/stores/docs/utils/factory"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { ViewStore } from "@/stores/stacks/viewBase"
import { Message } from "@/types/Message"
import { StreamInfo } from "@/types/Stream"
import { MSG_FORMAT } from "@/utils/editor"
import { getStreamFormat, setStreamFormat } from "@/utils/streamFormatCache"
import { mixStores, StoreOf } from "@priolo/jon"
import { debounce } from "../../../utils/time"
import { DOC_TYPE } from "../../docs/types"
import editorSetup from "../editorBase"
import loadBaseSetup, { LoadBaseStore } from "../loadBase"
import { MessageStore } from "../message"
import { StreamMessagesFilter } from "./utils/filter"



let globalInterval = 50

const setup = {

	state: {

		/** messaggi da visualizzare */
		messages: <Message[]>null,
		/** testo per la ricerca */
		textSearch: <string>null,
		/** filtro da applicare */
		filter: <StreamMessagesFilter>{
			subjects: [],
			interval: globalInterval,
			startSeq: null,
			startTime: null,
		},
		subjectsCustom: <string[]>[],
		/** DIALOG FILTER aperta */
		filtersOpen: false,

		// NOT REACTIVE
		connectionId: <string>null,
		stream: <Partial<StreamInfo>>null,
		/** sequenza primo messaggio della lista */
		rangeTop: <number>null,

		//#region VIEWBASE
		//#endregion

	},

	getters: {

		//#region VIEWBASE
		getTitle: (_: void, store?: ViewStore) => "STREAM MESSAGES",
		getSubTitle: (_: void, store?: ViewStore) => (<StreamMessagesStore>store).state.stream?.config?.name ?? "--",
		getSerialization: (_: void, store?: StreamMessagesStore) => {
			const state = store.state
			return {
				...viewSetup.getters.getSerialization(null, store),
				connectionId: state.connectionId,
				stream: state.stream, // bisogna memorizzare solo il config.name
				format: state.format,
				textSearch: state.textSearch,
				filter: { ...state.filter }
			}
		},
		//#endregion

		getIndexBySeq: (seq: number, store?: StreamMessagesStore) => store.state.messages.findIndex(m => m.seqNum == seq),
		getFiltered: (_: void, store?: StreamMessagesStore) => {
			const text = store.state.textSearch?.toLocaleLowerCase()?.trim()
			if (!text || text.length == 0 || !store.state.messages) return store.state.messages
			return store.state.messages.filter(message =>
				message.payload.toLowerCase().includes(text)
				|| message.subject.toLowerCase().includes(text)
			)
		},

	},

	actions: {

		//#region OVERWRITE

		setSerialization: (data: any, store?: StreamMessagesStore) => {
			viewSetup.actions.setSerialization(data, store)
			const state = store.state
			state.connectionId = data.connectionId
			state.stream = data.stream
			
			// Load format from cache first, fallback to default
			const cachedFormat = data.connectionId && data.stream?.config?.name 
				? getStreamFormat(data.connectionId, data.stream.config.name)
				: null
			state.format = cachedFormat || MSG_FORMAT.JSON
			
			state.textSearch = data.textSearch
			state.filter = data.filter
		},
		/** chiamato dallo store parent "LoaderBase" */
		fetch: async (_: void, loadStore?: LoadBaseStore) => {
			const store = <StreamMessagesStore>loadStore
			store.fetchNext()
		},
		/** il primo caricamento dei dati da visualizzare */
		fetchInit: async (_: void, loadStore?: LoadBaseStore) => {
			const store = <StreamMessagesStore>loadStore
			if (!store.state.stream?.config?.name || !store.state.connectionId || !store.state.stream?.state) {
				console.error("no params")
				return
			}

			// Load format from cache when we have stream info
			const cachedFormat = getStreamFormat(store.state.connectionId, store.state.stream.config.name)
			if (cachedFormat) {
				store.state.format = cachedFormat
				store._update()
			}

			store.state.rangeTop = null
			store.state.filter.interval = globalInterval
			store.state.filter.startSeq = store.state.stream.state.lastSeq
			await store.fetchWithFilter({
				interval: -globalInterval,
				startSeq: store.state.stream.state.lastSeq,
			})
			await loadBaseSetup.actions.fetch(_, store)
		},

		//#endregion

		async fetchIfVoid(_: void, store?: StreamMessagesStore) {
			if (!!store.state.messages) return

			// Also try to load format from cache if we have stream info
			if (store.state.connectionId && store.state.stream?.config?.name) {
				const cachedFormat = getStreamFormat(store.state.connectionId, store.state.stream.config.name)
				if (cachedFormat) {
					store.state.format = cachedFormat
					store._update()
				}
			}

			await store.fetchInit()
		},

		/** effettua una richiesta indicando un filtro */
		fetchWithFilter: async (
			filter: StreamMessagesFilter,
			store?: StreamMessagesStore
		) => {
			const name = store.state.stream?.config?.name
			const pre = filter.interval < 0

			if (filter.startSeq < store.state.stream.state.firstSeq) return 0
			if (filter.interval == 0) return 0

			// FETCH
			const msgs = await strApi.messages(store.state.connectionId, name, filter, { store, manageAbort: true }) ?? []

			// ADD
			let all = store.state.messages ?? []
			if (pre) {
				store.setMessages(msgs.concat(all))
			} else {
				// se ho un link del dettaglio MESSAGE e questo vuole sempre l'ultimo allora lo cambio
				const linked = store.state.linked as MessageStore
				if (msgs.length > 0 && !!linked && linked?.state.type == DOC_TYPE.MESSAGE && linked.state.linkToLast) {
					const msg = msgs[msgs.length - 1]
					debounce(`str-last-${store.state.uuid}`, () => linked.setMessage(msg), 300)
				}
				store.setMessages(all.concat(msgs))
			}
			return msgs.length
		},

		fetchPrev: async (_?: void, store?: StreamMessagesStore) => {
			const { filter, messages, stream } = store.state
			// with an empty list there is no message to continue from: use the START of the filter
			const startSeq = messages?.length > 0
				? messages[0].seqNum - 1
				: (filter.byTime ? null : filter.startSeq) ?? stream.state.lastSeq
			const interval = -filter.interval
			if (interval == 0) return 0
			const subjects = [...store.state.filter.subjects, ...store.state.subjectsCustom]
			return store.fetchWithFilter({ startSeq, interval, subjects })
		},

		fetchNext: async (_?: void, store?: StreamMessagesStore) => {
			const { filter, messages, stream } = store.state
			const interval = filter.interval
			if (interval == 0 /*|| startSeq >= store.state.stream.state.lastSeq*/) return 0
			const subjects = [...store.state.filter.subjects, ...store.state.subjectsCustom]
			// with an empty list there is no message to continue from: use the START of the filter
			if (!messages?.length) {
				return store.fetchWithFilter(filter.byTime
					? { byTime: true, startTime: filter.startTime, interval, subjects }
					: { startSeq: filter.startSeq ?? stream.state.lastSeq, interval, subjects }
				)
			}
			const startSeq = messages[messages.length - 1].seqNum + 1
			return store.fetchWithFilter({ startSeq, interval, subjects })
		},

		/** applico il filtro ricaricando completamente tutti i messages */
		filterApply: async (filter: StreamMessagesFilter, store?: StreamMessagesStore) => {

			// normalizzo e setto il filtro
			if (!filter.interval) filter.interval = 200
			const lastSeq = store.state.stream.state.lastSeq
			if (filter.startSeq == null && !filter.byTime) filter.startSeq = lastSeq
			store.setFilter(filter)

			const filterToSend = { ...filter }
			filterToSend.subjects = [...filter.subjects, ...store.state.subjectsCustom]
			// START is on the last message unless the user moves it: looking forward from there
			// would find nothing, so take the most recent matches instead
			if (!filter.byTime && filter.startSeq >= lastSeq) filterToSend.interval = -filter.interval

			// chiedo al BE 
			const msgs = await strApi.messages(store.state.connectionId, store.state.stream.config.name, filterToSend, { store }) ?? []
			store.state.rangeTop = msgs[0]?.seqNum ?? filter.startSeq
			store.setMessages(msgs)
		},

		/** apertura CARD MESSAGE-DETAIL */
		openMessageDetail(message: Message, store?: StreamMessagesStore) {
			const storeMsg = (store.state.linked as MessageStore)

			// se è gia' aperto il dettaglio del messaggio 
			if (storeMsg?.state.type == DOC_TYPE.MESSAGE) {
				// se è uguale a quello precedente allora lo chiudo
				if (storeMsg.state.message.seqNum == message.seqNum) {
					store.state.group.addLink({ view: null, parent: store, anim: true })
				} else {
					const msgSo: MessageStore = store.state.linked as MessageStore
					msgSo.setMessage(message)
				}
				// se invece è chiuso...
			} else {
				const view = buildMessageDetail(message, store.state.format, storeMsg?.state.autoFormat ?? false)
				store.state.group.addLink({ view, parent: store, anim: true })
			}
			store._update()
		},

		/** elimina un messaggio  */
		async deleteMessage(message: Message, store?: StreamMessagesStore) {
			if (!await store.alertOpen({
				title: "MESSAGE DELETE",
				body: "This action is irreversible.\nAre you sure you want to delete the MESSAGE?",
			})) return
			await strApi.messageRemove(store.state.connectionId, store.state.stream.config.name, message.seqNum, { store })
			store.setMessages(store.state.messages.filter(m => m.seqNum != message.seqNum))
			store.setSnackbar({
				open: true, type: MESSAGE_TYPE.SUCCESS, timeout: 5000,
				title: "DELETED",
				body: "it is gone forever",
			})
		},


	},

	mutators: {
		setMessages: (messages: Message[]) => ({ messages }),
		setTextSearch: (textSearch: string) => ({ textSearch }),
		setFilter: (filter: StreamMessagesFilter) => {
			globalInterval = filter.interval
			return { filter }
		},
		setSubjectsCustom: (subjectsCustom: string[]) => ({ subjectsCustom }),
		setFiltersOpen: (filtersOpen: boolean) => ({ filtersOpen }),
		setFormat: (format: MSG_FORMAT, store?: StreamMessagesStore) => {
			// Save to cache if we have stream info
			if (store?.state.connectionId && store?.state.stream?.config?.name) {
				setStreamFormat(store.state.connectionId, store.state.stream.config.name, format)
			}
			return { format }
		},
	},
}

// export type StreamMessagesState = typeof setup.state & ViewState & LoadBaseState & EditorState
// export type StreamMessagesGetters = typeof setup.getters
// export type StreamMessagesActions = typeof setup.actions
// export type StreamMessagesMutators = typeof setup.mutators
// export interface StreamMessagesStore extends ViewStore, LoadBaseStore, Omit<EditorStore, "setFormat">, StreamMessagesGetters, StreamMessagesActions, StreamMessagesMutators {
// 	state: StreamMessagesState
// }
const streamMessagesSetup = mixStores(viewSetup, loadBaseSetup, editorSetup, setup)
export interface StreamMessagesStore extends StoreOf<typeof streamMessagesSetup> {}
export default streamMessagesSetup

