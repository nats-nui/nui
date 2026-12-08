import objectStoresApi from "@/api/objectStores"
import cnnSo from "@/stores/connections"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { ViewStore } from "@/stores/stacks/viewBase"
import { DOC_TYPE } from "@/types"
import { ObjectStoreState } from "@/types/ObjectStore"
import { docsSo, utils } from "@priolo/jack"
import { mixStores, StoreOf } from "@priolo/jon"
import loadBaseSetup from "../loadBase"
import { buildObjectStore, buildObjectStoreNew } from "./utils/factory"

const setup = {
	state: {
		connectionId: <string>null,
		select: <string>null,
		all: <ObjectStoreState[]>null,
		textSearch: <string>null,
		width: 310,
	},
	getters: {
		getTitle: () => "OBJECT STORES",
		getSubTitle: (_: void, store?: ObjectStoresStore) => cnnSo.getById(store.state.connectionId)?.name,
		getSerialization: (_: void, store?: ObjectStoresStore) => ({
			...viewSetup.getters.getSerialization(null, store),
			connectionId: store.state.connectionId,
			select: store.state.select,
		}),
		getFiltered: (_: void, store?: ObjectStoresStore) => {
			const text = store.state.textSearch?.trim().toLowerCase()
			return text ? store.state.all?.filter(item => item.bucket.toLowerCase().includes(text)) : store.state.all
		},
	},
	actions: {
		setSerialization: (data: any, store?: ObjectStoresStore) => {
			viewSetup.actions.setSerialization(data, store)
			store.state.connectionId = data.connectionId
			store.state.select = data.select
		},
		async fetch(_: void, store?: ObjectStoresStore) {
			const items = await objectStoresApi.index(store.state.connectionId, { store, manageAbort: true })
			store.setAll(items)
			await loadBaseSetup.actions.fetch(_, store)
		},
		async fetchIfVoid(_: void, store?: ObjectStoresStore) {
			if (!store.state.all) await store.fetch()
		},
		create(_: void, store?: ObjectStoresStore) {
			const view = buildObjectStoreNew(store.state.connectionId)
			store.state.group.addLink({ view, parent: store, anim: true })
			store.setSelect(null)
		},
		select(name: string, store?: ObjectStoresStore) {
			const old = store.state.select
			const selected = name && old != name ? name : null
			const item = store.state.all?.find(value => value.bucket == selected)
			const view = item ? buildObjectStore(store.state.connectionId, item) : null
			store.setSelect(selected)
			store.state.group.addLink({ view, parent: store, anim: !old || !selected })
		},
		update(item: ObjectStoreState, store?: ObjectStoresStore) {
			const all = [...(store.state.all ?? [])]
			const index = all.findIndex(value => value.bucket == item.bucket)
			if (index < 0) all.push(item)
			else all[index] = item
			store.setAll(all)
		},
		async delete(_: void, store?: ObjectStoresStore) {
			const name = store.state.select
			if (!name || !await store.alertOpen({
				title: "OBJECT STORE DELETION",
				body: `This action is irreversible.\nAre you sure you want to delete "${name}" and its objects?`,
			})) return
			await objectStoresApi.remove(store.state.connectionId, name, { store })
			store.setAll(store.state.all.filter(item => item.bucket != name))
			store.setSelect(null)
			const cards = utils.findAll(docsSo.getAllCards(), { connectionId: store.state.connectionId })
				.filter(view =>
					(view.state.type == DOC_TYPE.OBJECT_STORE && view.state["objectStore"]?.bucket == name)
					|| ((view.state.type == DOC_TYPE.OBJECTS || view.state.type == DOC_TYPE.OBJECT) && view.state["bucket"]?.bucket == name))
			const matches = new Set(cards)
			for (const view of cards) {
				let parent = view.state.parent
				while (parent && !matches.has(parent)) parent = parent.state.parent
				if (!parent && view.state.group) await view.state.group.remove({ view, anim: false })
			}
			store.setSnackbar({ open: true, type: MESSAGE_TYPE.SUCCESS, title: "DELETED", body: "The object store has been removed." })
		},
	},
	mutators: {
		setAll: (all: ObjectStoreState[]) => ({ all }),
		setSelect: (select: string) => ({ select }),
		setTextSearch: (textSearch: string) => ({ textSearch }),
	},
}

const objectStoresSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectStoresStore extends StoreOf<typeof objectStoresSetup> {}
export default objectStoresSetup
