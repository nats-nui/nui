import objectsApi from "@/api/objects"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import viewSetup, { type ViewStore } from "@/stores/stacks/viewBase"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import type { BucketState } from "@/types/Bucket"
import type { CnnObject } from "@/types/Object"
import { utils } from "@priolo/jack"
import { mixStores, StoreOf } from "@priolo/jon"
import type { ObjectsState, ObjectsStore } from "."
import loadBaseSetup, { type LoadBaseStore } from "../loadBase"
import {
	canPreviewObject,
	getObjectPreviewKind,
	OBJECT_PREVIEW_MAX_SIZE,
	type ObjectPreviewKind,
} from "./utils/preview"



export type ObjectPreviewState = "idle" | "loading" | "ready" | "empty" | "unavailable" | "error"

/** OBJECT DETAIL */
const setup = {

	state: {
		connectionId: <string>null,
		bucket: <BucketState>null,
		object: <CnnObject>null,
		draft: <CnnObject>null,
		uploadFile: <File>null,
		editState: EDIT_STATE.READ,
		previewState: <ObjectPreviewState>"idle",
		previewKind: <ObjectPreviewKind>null,
		previewBlob: <Blob>null,
		previewError: <string>null,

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
				draft: state.editState == EDIT_STATE.NEW ? null : state.draft,
				editState: state.editState,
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

		getEditableObject: (_: void, store?: ObjectStore) => store.state.draft ?? store.state.object,
	},

	actions: {

		//#region OVERWRITE
		setSerialization: (data: any, store?: ViewStore) => {
			viewSetup.actions.setSerialization(data, store)
			const state = (<ObjectStore>store).state
			state.connectionId = data.connectionId
			state.bucket = data.bucket
			state.object = data.object
			state.draft = data.draft
			state.uploadFile = null
			state.editState = data.editState ?? EDIT_STATE.READ
			;(<ObjectStore>store).clearPreview()
		},
		async fetch(_: void, store?: LoadBaseStore) {
			const s = <ObjectStore>store
			if (s.state.editState == EDIT_STATE.NEW || !s.state.object?.name) return
			s.clearPreview()
			const object = await objectsApi.get(
				s.state.connectionId,
				s.state.bucket.bucket,
				s.state.object.name,
				false,
				{ store, manageAbort: true },
			)
			s.setObject(object)
			await loadBaseSetup.actions.fetch(_, store)
			await s.loadPreview()
		},
		//#endregion

		async fetchIfVoid(_: void, store?: ObjectStore) {
			if (store.state.editState == EDIT_STATE.NEW) {
				store.loadUploadPreview()
				return
			}
			await store.fetch()
		},

		edit(_: void, store?: ObjectStore) {
			if (!store.state.object) return
			store.setDraft(cloneObject(store.state.object))
			store.setEditState(EDIT_STATE.EDIT)
		},

		async save(_: void, store?: ObjectStore) {
			const draft = store.getEditableObject()
			const parent = store.getParentList()
			const originalName = store.state.object?.name
			const name = draft?.name?.trim()
			if (!name) {
				store.setSnackbar({
					open: true,
					type: MESSAGE_TYPE.ERROR,
					timeout: 4000,
					title: "NOT SAVED",
					body: "the object name is required",
				})
				return
			}

			const duplicate = parent?.state.all?.some(object =>
				object.name == name
				&& (store.state.editState == EDIT_STATE.NEW || object.name != originalName)
			)
			if (duplicate) {
				store.setSnackbar({
					open: true,
					type: MESSAGE_TYPE.ERROR,
					timeout: 4000,
					title: "NOT SAVED",
					body: `an object named "${name}" already exists`,
				})
				return
			}

			const meta = normalizeMeta({ ...draft, name })
			let object: CnnObject
			if (store.state.editState == EDIT_STATE.NEW) {
				if (!store.state.uploadFile) {
					store.setSnackbar({
						open: true,
						type: MESSAGE_TYPE.ERROR,
						timeout: 4000,
						title: "NOT SAVED",
						body: "the file to upload is no longer available",
					})
					return
				}
				await objectsApi.upload(
					store.state.connectionId,
					store.state.bucket.bucket,
					name,
					store.state.uploadFile,
					{ store },
				)
				object = await objectsApi.update(
					store.state.connectionId,
					store.state.bucket.bucket,
					name,
					meta,
					false,
					{ store },
				)
			} else {
				object = await objectsApi.update(
					store.state.connectionId,
					store.state.bucket.bucket,
					originalName,
					meta,
					false,
					{ store },
				)
			}

			store.setObject(object)
			store.setDraft(null)
			store.setUploadFile(null)
			store.setEditState(EDIT_STATE.READ)
			parent?.update({ object, previousName: originalName })
			parent?.setSelect(object.name)
			store.setSnackbar({
				open: true,
				type: MESSAGE_TYPE.SUCCESS,
				timeout: 5000,
				title: "SAVED",
				body: "the object has been saved",
			})
		},

		restore(_: void, store?: ObjectStore) {
			if (store.state.editState == EDIT_STATE.NEW) {
				store.getParentList()?.setSelect(null)
				store.state.group?.remove({ view: store, anim: true })
				if (!store.state.group) {
					store.setDraft(null)
					store.setUploadFile(null)
					store.setEditState(EDIT_STATE.READ)
				}
				return
			}
			store.setDraft(null)
			store.setUploadFile(null)
			store.setEditState(EDIT_STATE.READ)
		},

		loadUploadPreview(_: void, store?: ObjectStore) {
			const file = store.state.uploadFile
			const object = store.state.object
			if (!file || !object) return
			if (!canPreviewObject(object)) {
				store.setPreviewUnavailable({
					error: `Preview is limited to ${formatMiB(OBJECT_PREVIEW_MAX_SIZE)}. The file can still be uploaded.`,
					blob: file,
				})
				return
			}
			if (file.size == 0) {
				store.setPreviewEmpty()
				return
			}
			const kind = getObjectPreviewKind(object, file.type)
			if (kind == "unsupported") {
				store.setPreviewUnavailable({
					error: "This file type cannot be previewed. The file can still be uploaded.",
					blob: file,
				})
				return
			}
			store.setPreviewReady({ blob: file, kind })
		},

		async loadPreview(_: void, store?: ObjectStore) {
			const object = store.state.object
			if (!object?.name) return
			const connectionId = store.state.connectionId
			const bucketName = store.state.bucket?.bucket

			if (!canPreviewObject(object)) {
				store.setPreviewUnavailable({
					error: `Preview is limited to ${formatMiB(OBJECT_PREVIEW_MAX_SIZE)}. Use DOWNLOAD to open the complete file.`,
				})
				return
			}
			if (object.size == 0) {
				store.setPreviewEmpty()
				return
			}

			store.setPreviewLoading()
			try {
				const blob = await objectsApi.download(
					connectionId,
					bucketName,
					object.name,
					false,
					{
						store,
						manageAbort: true,
						loading: false,
						noError: true,
					},
				)
				if (
					store.state.connectionId != connectionId
					|| store.state.bucket?.bucket != bucketName
					|| store.state.object?.name != object.name
				) return
				if (blob.size == 0) {
					store.setPreviewEmpty()
					return
				}

				const kind = getObjectPreviewKind(object, blob.type)
				if (kind == "unsupported") {
					store.setPreviewUnavailable({
						error: "This file type cannot be previewed. Use DOWNLOAD to open it.",
						blob,
					})
					return
				}
				store.setPreviewReady({ blob, kind })
			} catch (error) {
				if ((error as DOMException).name == "AbortError") return
				const message = error instanceof Error ? error.message : "Unable to load the preview"
				store.setPreviewError(message)
			}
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

		onRemoval(_: void, store?: ObjectStore) {
			store.clearPreview()
			viewSetup.actions.onRemoval(_, store)
		},
	},

	mutators: {
		setObject: (object: CnnObject) => ({ object }),
		setDraft: (draft: CnnObject) => ({ draft }),
		updateDraft: (patch: Partial<CnnObject>, store?: ObjectStore) => ({
			draft: { ...store.state.draft, ...patch },
		}),
		setUploadFile: (uploadFile: File) => ({ uploadFile }),
		setEditState: (editState: EDIT_STATE) => ({ editState }),
		clearPreview: () => ({
			previewState: <ObjectPreviewState>"idle",
			previewKind: <ObjectPreviewKind>null,
			previewBlob: <Blob>null,
			previewError: <string>null,
		}),
		setPreviewLoading: () => ({
			previewState: <ObjectPreviewState>"loading",
			previewKind: <ObjectPreviewKind>null,
			previewBlob: <Blob>null,
			previewError: <string>null,
		}),
		setPreviewReady: (preview: { blob: Blob, kind: ObjectPreviewKind }) => ({
			previewState: <ObjectPreviewState>"ready",
			previewKind: preview.kind,
			previewBlob: preview.blob,
			previewError: <string>null,
		}),
		setPreviewEmpty: () => ({
			previewState: <ObjectPreviewState>"empty",
			previewKind: <ObjectPreviewKind>null,
			previewBlob: <Blob>null,
			previewError: <string>null,
		}),
		setPreviewUnavailable: (preview: { error: string, blob?: Blob }) => ({
			previewState: <ObjectPreviewState>"unavailable",
			previewKind: <ObjectPreviewKind>null,
			previewBlob: preview.blob ?? null,
			previewError: preview.error,
		}),
		setPreviewError: (previewError: string) => ({
			previewState: <ObjectPreviewState>"error",
			previewKind: <ObjectPreviewKind>null,
			previewBlob: <Blob>null,
			previewError,
		}),
	},
}

function cloneObject(object: CnnObject): CnnObject {
	return {
		...object,
		headers: Object.fromEntries(
			Object.entries(object.headers ?? {}).map(([key, values]) => [key, [...values]]),
		),
		metadata: { ...object.metadata },
		opts: object.opts ? {
			...object.opts,
			link: object.opts.link ? { ...object.opts.link } : undefined,
		} : undefined,
	}
}

function normalizeMeta(object: CnnObject): Partial<CnnObject> {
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

function formatMiB(bytes: number): string {
	return `${bytes / 1024 / 1024} MiB`
}

const objectSetup = mixStores(viewSetup, loadBaseSetup, setup)
export interface ObjectStore extends StoreOf<typeof objectSetup> {}
export type ObjectState = ObjectStore["state"]
export default objectSetup
