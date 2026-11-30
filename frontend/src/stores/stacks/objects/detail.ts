import objectsApi from "@/api/objects"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { ViewStore } from "@/stores/stacks/viewBase"
import { DOC_TYPE } from "@/types"
import { BucketState } from "@/types/Bucket"
import { CnnObject } from "@/types/Object"
import { utils } from "@priolo/jack"
import { mixStores, StoreOf } from "@priolo/jon"
import { ObjectsState, ObjectsStore } from "."
import loadBaseSetup, { LoadBaseStore } from "../loadBase"



/** OBJECT DETAIL */
const setup = {

	state: {
		connectionId: <string>null,
		bucket: <BucketState>null,
		object: <CnnObject>null,

		//#region VIEWBASE
		width: 390,
		//#endregion
	},

	getters: {

		//#region VIEWBASE
		getTitle: (_: void, store?: ViewStore) => "OBJECT DETAIL",
		getSubTitle: (_: void, store?: ViewStore) => {
			const state = (<ObjectStore>store).state
			return `${state.bucket?.bucket ?? "--"} / ${state.object?.name ?? "--"}`
		},
		getSerialization: (_: void, store?: ViewStore) => {
			const state = (<ObjectStore>store).state
			return {
				...viewSetup.getters.getSerialization(null, store),
				connectionId: state.connectionId,
				bucket: state.bucket,
				object: state.object,
			}
		},
		//#endregion

		getParentList: (_: void, store?: ObjectStore): ObjectsStore => utils.findInRoot(
			store.state.group.state.all,
			{
				type: DOC_TYPE.OBJECTS,
				connectionId: store.state.connectionId,
				bucket: { bucket: store.state.bucket?.bucket },
			} as Partial<ObjectsState>,
		) as ObjectsStore,
	},

	actions: {

		//#region OVERWRITE
		setSerialization: (data: any, store?: ViewStore) => {
			viewSetup.actions.setSerialization(data, store)
			const state = (<ObjectStore>store).state
			state.connectionId = data.connectionId
			state.bucket = data.bucket
			state.object = data.object
		},
		async fetch(_: void, store?: LoadBaseStore) {
			const s = <ObjectStore>store
			if (!s.state.object?.name) return
			const object = await objectsApi.get(
				s.state.connectionId,
				s.state.bucket.bucket,
				s.state.object.name,
				false,
				{ store, manageAbort: true },
			)
			s.setObject(object)
			await loadBaseSetup.actions.fetch(_, store)
		},
		//#endregion

		async fetchIfVoid(_: void, store?: ObjectStore) {
			await store.fetch()
		},

		async download(_: void, store?: ObjectStore) {
			const object = store.state.object
			if (!object?.name) return
			const content = await objectsApi.download(
				store.state.connectionId,
				store.state.bucket.bucket,
				object.name,
				false,
				{ store, manageAbort: true },
			)
			const url = URL.createObjectURL(content)
			const link = document.createElement("a")
			link.href = url
			link.download = object.name
			document.body.appendChild(link)
			link.click()
			link.remove()
			URL.revokeObjectURL(url)
		},

		async delete(_: void, store?: ObjectStore) {
			const object = store.state.object
			if (!object?.name) return
			if (!await store.alertOpen({
				title: "OBJECT DELETION",
				body: `This action is irreversible.\nAre you sure you want to delete "${object.name}"?`,
			})) return

			await objectsApi.remove(
				store.state.connectionId,
				store.state.bucket.bucket,
				object.name,
				false,
				{ store },
			)

			const parent = store.getParentList()
			parent?.setAll(parent.state.all?.filter(item => item.name != object.name) ?? [])
			parent?.setSelect(null)
			store.state.group.remove({ view: store, anim: true })

			const snackbarStore = parent ?? store
			snackbarStore.setSnackbar({
				open: true,
				type: MESSAGE_TYPE.SUCCESS,
				timeout: 5000,
				title: "DELETED",
				body: "the object has been removed",
			})
		},
	},

	mutators: {
		setObject: (object: CnnObject) => ({ object }),
	},
}

const objectSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectStore extends StoreOf<typeof objectSetup> {}
export type ObjectState = ObjectStore["state"]
export default objectSetup
