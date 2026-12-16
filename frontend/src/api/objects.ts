import logSo from "@/stores/log"
import { MESSAGE_TYPE } from "@/stores/log/utils"
import { LoadBaseStore } from "@/stores/stacks/loadBase"
import ajax, { CallOptions } from "@/plugins/AjaxService"
import { BucketObject } from "@/types/Object"
import { encodeUrl } from "@/plugins/AjaxService/utils"
import { LOAD_STATE } from "@priolo/jack"


type ObjectMeta = Partial<Pick<BucketObject, "name" | "description" | "headers" | "metadata" | "opts">>

/** INDEX */
function index(
	connectionId: string,
	objectStoreName: string,
	showDeleted = false,
	opt?: CallOptions,
): Promise<BucketObject[]> {
	const query = showDeleted ? "?show_deleted=true" : ""
	return ajax.get(`connection/${connectionId}/obj/${objectStoreName}/object${query}`, null, opt)
}

/** GET */
function get(
	connectionId: string,
	objectStoreName: string,
	objectName: string,
	showDeleted = false,
	opt?: CallOptions,
): Promise<BucketObject> {
	const query = showDeleted ? "?show_deleted=true" : ""
	return ajax.get(`connection/${connectionId}/obj/${objectStoreName}/object/${objectName}${query}`, null, opt)
}

/** UPDATE METADATA */
function update(
	connectionId: string,
	objectStoreName: string,
	objectName: string,
	meta: ObjectMeta,
	showDeleted = false,
	opt: CallOptions = {},
): Promise<BucketObject> {
	const data = {
		name: meta.name,
		description: meta.description,
		headers: meta.headers,
		metadata: meta.metadata,
		opts: meta.opts ? {
			link: meta.opts.link,
			chunk_size: meta.opts.chunkSize,
		} : undefined,
	}
	const query = showDeleted ? "?show_deleted=true" : ""
	return ajax.post(
		`connection/${connectionId}/obj/${objectStoreName}/object/${objectName}${query}`,
		data,
		{ ...opt, noSnake: true },
	)
}

/** DELETE */
function remove(
	connectionId: string,
	objectStoreName: string,
	objectName: string,
	showDeleted = false,
	opt?: CallOptions,
): Promise<void> {
	const query = showDeleted ? "?show_deleted=true" : ""
	return ajax.delete(`connection/${connectionId}/obj/${objectStoreName}/object/${objectName}${query}`, null, opt)
}

/** DOWNLOAD CONTENT */
async function download(
	connectionId: string,
	objectStoreName: string,
	objectName: string,
	showDeleted = false,
	opt: CallOptions = {},
): Promise<Blob> {
	const query = showDeleted ? "?show_deleted=true" : ""
	const response = await sendContent(
		`connection/${connectionId}/obj/${objectStoreName}/object/${objectName}/content${query}`,
		{ method: "GET" },
		opt,
	)
	return response.blob()
}

/** UPLOAD CONTENT */
async function upload(
	connectionId: string,
	objectStoreName: string,
	objectName: string,
	payload: Blob,
	opt: CallOptions = {},
): Promise<void> {
	const data = new FormData()
	data.append("payload", payload, objectName)
	await sendContent(
		`connection/${connectionId}/obj/${objectStoreName}/object/${objectName}/content`,
		{ method: "POST", body: data },
		opt,
	)
}

async function sendContent(path: string, init: RequestInit, opt: CallOptions): Promise<Response> {
	const store = opt.store as LoadBaseStore
	let failed = false
	let httpError = false
	let signal = opt.signal
	if (opt.manageAbort && store) {
		store.fetchAbort?.()
		store.state.fetchAbort = new AbortController()
		signal = store.state.fetchAbort.signal
	}

	try {
		if (opt.loading !== false) store?.setLoadingState?.(LOAD_STATE.LOADING)
		const baseUrl = import.meta.env.VITE_TARGET === "desktop"
			? "http://localhost:31311/api/"
			: "./api/"
		const response = await fetch(`${baseUrl}${encodeUrl(path)}`, { ...init, signal })

		if (!response.ok) {
			let body: { error?: string } = null
			try {
				body = await response.json()
			} catch {
				// The object download endpoint may return a non-JSON error body.
			}
			const error = body?.error ?? `${response.status} generic`
			httpError = true
			if (!opt.noError) {
				logSo.add({
					type: MESSAGE_TYPE.ERROR,
					title: `http:error:${response.status}`,
					body: error,
					targetId: opt.store?.state?.uuid,
				})
			}
			throw new Error(error)
		}
		return response
	} catch (error) {
		failed = true
		if (!httpError && !opt.noError && (error as DOMException).name !== "AbortError") {
			logSo.add({
				type: MESSAGE_TYPE.ERROR,
				title: "http:error:fetch",
				body: String(error),
				targetId: opt.store?.state?.uuid,
			})
		}
		throw error
	} finally {
		if (opt.loading !== false) {
			store?.setLoadingState?.(failed && !opt.noError ? LOAD_STATE.ERROR : LOAD_STATE.IDLE)
		}
	}
}

const api = {
	index,
	get,
	update,
	remove,
	download,
	upload,
}
export default api
