import objectsApi from "@/api/objects"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { type ViewStore } from "@/stores/stacks/viewBase"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import type { ObjectStoreRef } from "@/types/ObjectStore"
import type { BucketObject } from "@/types/Object"
import { utils } from "@priolo/jack"
import { mixStores, StoreOf } from "@priolo/jon"
import type { ObjectsState, ObjectsStore } from "."
import loadBaseSetup from "../loadBase"



export enum PREVIEW_STATE {
	VOID = "void",
	LOADING = "loading",
	LOADED = "loaded",
	ERROR = "error",
}

const setup = {

	state: {
		connectionId: <string>null,
		bucket: <ObjectStoreRef>null,
		editState: EDIT_STATE.READ,
		saving: false,

		/** oggetto visualizzato */
		object: <BucketObject>null,

		/** il file selezionato */
		uploadFile: <File>null,
		/** il blob caricato dal BE */
		previewBlob: <Blob>null,
		previewState: <PREVIEW_STATE>PREVIEW_STATE.VOID,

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
				editState: state.editState,
				object: state.object,
			}
		},
		//#endregion

		getParentList: (_: void, store?: ObjectStore): ObjectsStore => {
			const views = store.state.group?.state?.all
			if (!views) return null
			return utils.findInRoot(
				views,
				{
					type: DOC_TYPE.OBJECTS,
					connectionId: store.state.connectionId,
					bucket: { bucket: store.state.bucket?.bucket },
				} as Partial<ObjectsState>,
			) as ObjectsStore
		},
	},

	actions: {

		//#region OVERWRITE

		setSerialization: (data: any, store?: ObjectStore) => {
			viewSetup.actions.setSerialization(data, store)
			const state = (<ObjectStore>store).state
			state.connectionId = data.connectionId
			state.bucket = data.bucket
			state.object = data.object
			state.uploadFile = null
			state.editState = data.editState ?? EDIT_STATE.READ
		},
		async fetch(_: void, store?: ObjectStore) {
			if (store.state.editState == EDIT_STATE.NEW || !store.state.object?.name) return
			const object = await objectsApi.get(
				store.state.connectionId,
				store.state.bucket.bucket,
				store.state.object.name,
				true,
				{ store, manageAbort: true },
			)
			store.setObject(object)
			await store.loadBlob()
			store.setUploadFile(null)
			await loadBaseSetup.actions.fetch(_, store)
		},
		/**
		 * Caricamento della preview dal blob dal BE
		 */
		async loadBlob(_: void, store?: ObjectStore) {
			const object = store.state.object
			const connectionId = store.state.connectionId
			const bucketName = store.state.bucket?.bucket
			if (!object?.name || !connectionId || !bucketName) return

			store.setPreviewState(PREVIEW_STATE.LOADING)
			try {
				const blob = await objectsApi.download(
					connectionId,
					bucketName,
					object.name,
					false,
					{ store, manageAbort: true, loading: false, noError: true, },
				)
				store.setPreviewBlob(blob)
				store.setPreviewState(PREVIEW_STATE.LOADED)
			} catch (error) {
				store.setPreviewBlob(null)
				store.setPreviewState(PREVIEW_STATE.ERROR)
			}
		},

		//#endregion

		async save(_: void, store?: ObjectStore) {

			if (!store.state.object?.name) {
				store.setSnackbar({ open: true, type: MESSAGE_TYPE.ERROR, title: "NOT SAVED", body: "the object name is required" })
				return
			}
			if (store.state.editState == EDIT_STATE.NEW && !store.state.uploadFile) {
				store.setSnackbar({ open: true, type: MESSAGE_TYPE.ERROR, title: "NOT SAVED", body: "the file to upload is no longer available" })
				return
			}
			const name = store.state.object?.name
			const meta = normalizeMeta({ ...store.state.object, name })

			store.setSaving(true)
			store.setSnackbar({ open: true, type: MESSAGE_TYPE.INFO, title: "SAVING", body: "... please wait.",})
			if (!!store.state.uploadFile) {
				await objectsApi.upload(
					store.state.connectionId,
					store.state.bucket.bucket,
					name,
					store.state.uploadFile,
					{ store },
				)
			}
			const object = await objectsApi.update(
				store.state.connectionId,
				store.state.bucket.bucket,
				name,
				meta,
				false,
				{ store },
			)
			store.setSaving(false)

			store.setObject(object)
			store.setEditState(EDIT_STATE.READ)
			store.setSnackbar({ open: true, type: MESSAGE_TYPE.SUCCESS, title: "SAVED", body: "the object has been saved",})

			// update the parent list
			const parent = store.getParentList()
			parent?.fetch()
			parent?.setSelect(object.name)
		},

		restore(_: void, store?: ObjectStore) {
			if (store.state.editState == EDIT_STATE.NEW) {
				store.getParentList()?.setSelect(null)
				store.state.group?.remove({ view: store, anim: true })
			}
			store.fetch()
			store.setEditState(EDIT_STATE.READ)
		},

		async download(_: void, store?: ObjectStore) {
			const object = store.state.object
			if (!object?.name) return
			const content = store.state.previewBlob ?? await objectsApi.download(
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

			// update the parent list and remove this view from the group
			const parent = store.getParentList()
			parent?.setSelect(null)
			store.state.group.remove({ view: store, anim: true })
			parent?.fetch()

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
		setEditState: (editState: EDIT_STATE) => ({ editState }),
		setSaving: (saving: boolean) => ({ saving }),
		setObject: (object: BucketObject) => ({ object }),
		setPreviewBlob: (previewBlob: Blob) => ({ previewBlob }),
		setPreviewState: (previewState: PREVIEW_STATE) => ({ previewState }),
		setUploadFile: (uploadFile: File) => ({ uploadFile }),
	},
}

function normalizeMeta(object: BucketObject): Partial<BucketObject> {
	const link = object.opts?.link
	return {
		name: object.name,
		description: object.description,
		headers: object.headers,
		metadata: object.metadata,
		opts: object.opts ? {
			...object.opts,
			link: link?.bucket?.trim() || link?.name?.trim()
				? { bucket: link.bucket?.trim(), name: link.name?.trim() }
				: undefined,
		} : undefined,
	}
}

const objectSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectStore extends StoreOf<typeof objectSetup> { }
export type ObjectState = ObjectStore["state"]
export default objectSetup
