import objectStoresApi from "@/api/objectStores"
import docSo from "@/stores/docs"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { ViewStore } from "@/stores/stacks/viewBase"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { ObjectStoreConfig, ObjectStoreState } from "@/types/ObjectStore"
import { focusSo, utils, VIEW_SIZE } from "@priolo/jack"
import { mixStores, StoreOf } from "@priolo/jon"
import { ObjectStoresStore } from "."
import { buildStore } from "../../docs/utils/factory"
import { JsonConfigState, JsonConfigStore } from "../jsonconfig"
import loadBaseSetup from "../loadBase"
import { buildObjects } from "../objects/utils/factory"

const setup = {
	state: {
		connectionId: <string>null,
		objectStore: <ObjectStoreState>null,
		editState: EDIT_STATE.READ,
		width: 230,
		size: VIEW_SIZE.COMPACT,
	},
	getters: {
		getTitle: () => "OBJECT STORE",
		getSubTitle: (_: void, store?: ObjectStoreDetailStore) => store.state.objectStore?.bucket ?? "--",
		getSerialization: (_: void, store?: ObjectStoreDetailStore) => ({
			...viewSetup.getters.getSerialization(null, store),
			connectionId: store.state.connectionId,
			objectStore: store.state.objectStore,
			editState: store.state.editState,
		}),
		getParentList: (_: void, store?: ObjectStoreDetailStore): ObjectStoresStore => utils.findInRoot(store.state.group.state.all, {
			type: DOC_TYPE.OBJECT_STORES,
			connectionId: store.state.connectionId,
		} as Partial<ObjectStoresStore["state"]>) as ObjectStoresStore,
		getObjectsOpen: (_: void, store?: ObjectStoreDetailStore) => store.state.linked?.state.type == DOC_TYPE.OBJECTS,
	},
	actions: {
		setSerialization: (data: any, store?: ObjectStoreDetailStore) => {
			viewSetup.actions.setSerialization(data, store)
			store.state.connectionId = data.connectionId
			store.state.objectStore = data.objectStore
			store.state.editState = data.editState
		},
		onLinked: (_: void, store?: ViewStore) => {
			const detail = store as ObjectStoreDetailStore
			if (store.state.group && store.state.parent && detail.state.editState == EDIT_STATE.READ
				&& detail.state.objectStore?.bucket && !store.state.linked && docSo.state.cardOptions[store.state.type] == DOC_TYPE.OBJECTS) {
				detail.openObjects()
			}
		},
		async fetch(_: void, store?: ObjectStoreDetailStore) {
			if (!store.state.objectStore?.bucket) return
			const item = await objectStoresApi.get(store.state.connectionId, store.state.objectStore.bucket, { store, manageAbort: true })
			store.setObjectStore(item)
		},
		async fetchIfVoid(_: void, store?: ObjectStoreDetailStore) {
			if (store.state.editState != EDIT_STATE.NEW) await store.fetch()
		},
		async save(_: void, store?: ObjectStoreDetailStore) {
			const config = store.state.objectStore?.config
			if (!config?.bucket?.trim()) {
				store.setSnackbar({ open: true, type: MESSAGE_TYPE.ERROR, title: "NOT SAVED", body: "The object store name is required." })
				return
			}
			if (store.state.editState != EDIT_STATE.NEW && config.bucket != store.state.objectStore.bucket) {
				store.setSnackbar({ open: true, type: MESSAGE_TYPE.ERROR, title: "NOT SAVED", body: "The object store name cannot be changed." })
				return
			}
			const saved = store.state.editState == EDIT_STATE.NEW
				? await objectStoresApi.create(store.state.connectionId, config, { store })
				: await objectStoresApi.update(store.state.connectionId, config, { store })
			store.setObjectStore(saved)
			store.setEditState(EDIT_STATE.READ)
			store.getParentList()?.update(saved)
			store.getParentList()?.setSelect(saved.bucket)
			await store.fetch()
			store.setSnackbar({ open: true, type: MESSAGE_TYPE.SUCCESS, title: "SAVED", body: "The object store has been saved." })
		},
		async restore(_: void, store?: ObjectStoreDetailStore) {
			if (store.state.editState == EDIT_STATE.NEW) {
				store.state.group.remove({ view: store, anim: true })
				return
			}
			await store.fetch()
			store.setEditState(EDIT_STATE.READ)
		},
		openObjects(_: void, store?: ObjectStoreDetailStore) {
			if (store.state.editState != EDIT_STATE.READ || !store.state.objectStore?.bucket) return
			const detached = focusSo.state.shiftKey
			const view = !store.getObjectsOpen() || detached ? buildObjects(store.state.connectionId, { bucket: store.state.objectStore.bucket }) : null
			store.state.group[detached ? "add" : "addLink"]({ view, parent: store, anim: true })
		},
		openJsonConfig(_: void, store?: ObjectStoreDetailStore) {
			if (store.state.linked?.state.type == DOC_TYPE.JSON_CONFIG) {
				store.state.group.addLink({ view: null, parent: store, anim: true })
				return
			}
			const configStore = buildStore({
				type: DOC_TYPE.JSON_CONFIG,
				value: JSON.stringify(store.state.objectStore.config),
				title: `OBJECT STORE: ${store.state.objectStore.bucket}`,
				onClose: (value: string) => {
					if (value) store.setConfig(JSON.parse(value) as ObjectStoreConfig)
				},
			} as JsonConfigState) as JsonConfigStore
			store.state.group.addLink({ view: configStore, parent: store, anim: true })
		},
	},
	mutators: {
		setObjectStore: (objectStore: ObjectStoreState) => ({ objectStore }),
		setConfig: (config: ObjectStoreConfig, store?: ObjectStoreDetailStore) => ({
			objectStore: { ...store.state.objectStore, config },
		}),
		setEditState: (editState: EDIT_STATE) => ({ editState }),
	},
}

const objectStoreDetailSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectStoreDetailStore extends StoreOf<typeof objectStoreDetailSetup> {}
export default objectStoreDetailSetup
