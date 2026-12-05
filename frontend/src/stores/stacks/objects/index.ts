import objectsApi from "@/api/objects"
import cnnSo from "@/stores/connections"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { ViewStore } from "@/stores/stacks/viewBase"
import { BucketState } from "@/types/Bucket"
import { BucketObject } from "@/types/Object"
import { mixStores, StoreOf } from "@priolo/jon"
import loadBaseSetup, { LoadBaseStore } from "../loadBase"
import { buildObject, buildObjectNew } from "./utils/factory"



/** OBJECTS COLLECTION */
const setup = {

	state: {
		connectionId: <string>null,
		bucket: <BucketState>null,
		select: <string>null,
		all: <BucketObject[]>null,
		textSearch: <string>null,
		showDeleted: false,

		//#region VIEWBASE
		width: 380,
		//#endregion
	},

	getters: {

		//#region VIEWBASE
		getTitle: (_: void, store?: ViewStore) => "OBJECTS",
		getSubTitle: (_: void, store?: ViewStore) => {
			const state = (<ObjectsStore>store).state
			const connection = cnnSo.getById(state.connectionId)?.name ?? "--"
			return `${connection} / ${state.bucket?.bucket ?? "--"}`
		},
		getSerialization: (_: void, store?: ViewStore) => {
			const state = (<ObjectsStore>store).state
			return {
				...viewSetup.getters.getSerialization(null, store),
				connectionId: state.connectionId,
				bucket: state.bucket,
				select: state.select,
			}
		},
		//#endregion

		getByName(name: string, store?: ObjectsStore) {
			if (!name) return null
			return store.state.all?.find(object => object.name == name)
		},
		getIndexByName(name: string, store?: ObjectsStore) {
			if (!name) return -1
			return store.state.all?.findIndex(object => object.name == name) ?? -1
		},

		getFiltered(_: void, store?: ObjectsStore) {
			const text = store.state.textSearch?.toLocaleLowerCase()?.trim()
			if (!text || !store.state.all) return store.state.all
			return store.state.all.filter(object =>
				object.name.toLowerCase().includes(text)
			)
		},
	},

	actions: {

		//#region OVERWRITE
		setSerialization: (data: any, store?: ViewStore) => {
			viewSetup.actions.setSerialization(data, store)
			const state = (<ObjectsStore>store).state
			state.connectionId = data.connectionId
			state.bucket = data.bucket
			state.select = data.select
		},
		async fetch(_: void, store?: LoadBaseStore) {
			const s = <ObjectsStore>store
			const objects = await objectsApi.index(
				s.state.connectionId,
				s.state.bucket.bucket,
				s.state.showDeleted,
				{ store, manageAbort: true },
			)
			s.setAll(objects)
			await loadBaseSetup.actions.fetch(_, store)
		},
		//#endregion

		async fetchIfVoid(_: void, store?: ObjectsStore) {
			if (store.state.all) return
			await store.fetch()
		},

		async toggleShowDeleted(_: void, store?: ObjectsStore) {
			store.setShowDeleted(!store.state.showDeleted)
			await store.fetch()
		},

		upload(file: File, store?: ObjectsStore) {
			if (!file) return
			if (store.state.all?.some(object => object.name == file.name)) {
				store.setSnackbar({
					open: true,
					type: MESSAGE_TYPE.ERROR,
					timeout: 5000,
					title: "UPLOAD FAILED",
					body: `an object named "${file.name}" already exists`,
				})
				return
			}
			const view = buildObjectNew(store.state.connectionId, store.state.bucket, file)
			store.state.group.addLink({ view, parent: store, anim: true })
			store.setSelect(null)
		},

		update(payload: { object: BucketObject, previousName?: string }, store?: ObjectsStore) {
			const { object, previousName } = payload
			const all = [...(store.state.all ?? [])]
			const index = store.getIndexByName(previousName ?? object.name)
			if (index == -1) all.push(object)
			else all[index] = object
			store.setAll(all)
		},

		select(name: string, store?: ObjectsStore) {
			const oldName = store.state.select
			const newName = name && oldName != name ? name : null
			const view = newName
				? buildObject(store.state.connectionId, store.state.bucket, store.getByName(newName))
				: null
			store.setSelect(newName)
			store.state.group.addLink({ view, parent: store, anim: !oldName || !newName })
		},
	},

	mutators: {
		setAll: (all: BucketObject[]) => ({ all }),
		setSelect: (select: string) => ({ select }),
		setTextSearch: (textSearch: string) => ({ textSearch }),
		setShowDeleted: (showDeleted: boolean) => ({ showDeleted }),
	},
}

const objectsSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectsStore extends StoreOf<typeof objectsSetup> {}
export type ObjectsState = ObjectsStore["state"]
export default objectsSetup
