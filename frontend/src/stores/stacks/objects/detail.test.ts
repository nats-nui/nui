import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { EDIT_STATE } from "@/types"
import type { BucketState } from "@/types/Bucket"
import { STORAGE } from "@/types/Stream"
import objectSetup from "./detail"



const apiMocks = vi.hoisted(() => ({
	get: vi.fn(),
	download: vi.fn(),
	update: vi.fn(),
	upload: vi.fn(),
}))

const viewSetupMock = vi.hoisted(() => ({
	state: {},
	getters: {
		getSerialization: () => ({}),
	},
	actions: {
		setSerialization: vi.fn(),
		onRemoval: vi.fn(),
	},
	mutators: {
		setSnackbar: vi.fn(),
	},
}))

vi.mock("@priolo/jack", () => ({
	utils: {
		findInRoot: vi.fn(),
	},
}))

vi.mock("@/stores/stacks/viewBase", () => ({
	default: viewSetupMock,
}))

vi.mock("@/stores/stacks/loadBase", () => ({
	default: {
		state: {
			fetchAbort: null,
		},
		actions: {
			fetch: vi.fn(),
		},
		mutators: {
			setLoadingState: vi.fn(),
		},
	},
}))

vi.mock("@/api/objects", () => ({
	default: {
		get: apiMocks.get,
		download: apiMocks.download,
		update: apiMocks.update,
		upload: apiMocks.upload,
		remove: vi.fn(),
	},
}))

const textObject = {
	name: "notes.txt",
	bucket: "bucket",
	nuid: "nuid",
	size: 5,
	mtime: "",
	chunks: 1,
}

const bucket: BucketState = {
	bucket: "bucket",
	values: 0,
	history: 1,
	ttl: 0,
	backingStore: STORAGE.FILE,
	bytes: 0,
	compressed: false,
}

describe("Object preview store", () => {
	beforeEach(() => {
		apiMocks.get.mockReset()
		apiMocks.download.mockReset()
		apiMocks.update.mockReset()
		apiMocks.upload.mockReset()
	})

	it("loads metadata and preview content together", async () => {
		const store = createStore(objectSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = textObject
		apiMocks.get.mockResolvedValue(textObject)
		apiMocks.download.mockResolvedValue(new Blob(["hello"], { type: "text/plain" }))

		await store.fetch()

		expect(store.state.previewState).toBe("ready")
		expect(store.state.previewKind).toBe("text")
		expect(await store.state.previewBlob.text()).toBe("hello")
		expect(apiMocks.download).toHaveBeenCalledWith(
			"connection",
			"bucket",
			"notes.txt",
			false,
			expect.objectContaining({ loading: false, noError: true }),
		)
	})

	it("does not download content over 5 MiB", async () => {
		const store = createStore(objectSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = { ...textObject, size: 5 * 1024 * 1024 + 1 }

		await store.loadPreview()

		expect(store.state.previewState).toBe("unavailable")
		expect(store.state.previewError).toContain("5 MiB")
		expect(apiMocks.download).not.toHaveBeenCalled()
	})

	it("keeps an unsupported Blob available for DOWNLOAD", async () => {
		const store = createStore(objectSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = { ...textObject, name: "archive.zip", size: 4 }
		const blob = new Blob(["data"], { type: "application/zip" })
		apiMocks.download.mockResolvedValue(blob)

		await store.loadPreview()

		expect(store.state.previewState).toBe("unavailable")
		expect(store.state.previewBlob).toBe(blob)
		expect(store.state.previewKind).toBeNull()
	})

	it("previews an upload without downloading it", () => {
		const store = createStore(objectSetup)
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })
		store.state.object = { ...textObject, size: file.size }
		store.state.uploadFile = file
		store.state.editState = EDIT_STATE.NEW

		store.fetchIfVoid()

		expect(store.state.previewState).toBe("ready")
		expect(store.state.previewKind).toBe("text")
		expect(store.state.previewBlob).toBe(file)
		expect(apiMocks.download).not.toHaveBeenCalled()
	})

	it("uploads content and then saves metadata for a new object", async () => {
		const store = createStore(objectSetup)
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })
		const draft = {
			...textObject,
			description: "uploaded note",
			metadata: { source: "test" },
		}
		const saved = { ...draft, nuid: "saved-nuid", size: file.size }
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = draft
		store.state.draft = draft
		store.state.uploadFile = file
		store.state.editState = EDIT_STATE.NEW
		apiMocks.upload.mockResolvedValue(undefined)
		apiMocks.update.mockResolvedValue(saved)

		await store.save()

		expect(apiMocks.upload).toHaveBeenCalledWith(
			"connection",
			"bucket",
			"notes.txt",
			file,
			expect.objectContaining({ store }),
		)
		expect(apiMocks.update).toHaveBeenCalledWith(
			"connection",
			"bucket",
			"notes.txt",
			expect.objectContaining({
				name: "notes.txt",
				description: "uploaded note",
				metadata: { source: "test" },
			}),
			false,
			expect.objectContaining({ store }),
		)
		expect(store.state.object).toBe(saved)
		expect(store.state.editState).toBe(EDIT_STATE.READ)
		expect(store.state.uploadFile).toBeNull()
	})

	it("uses the original name as path while renaming an object", async () => {
		const store = createStore(objectSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = textObject
		store.edit()
		store.updateDraft({ name: "renamed.txt", description: "renamed" })
		const saved = { ...textObject, name: "renamed.txt", description: "renamed" }
		apiMocks.update.mockResolvedValue(saved)

		await store.save()

		expect(apiMocks.update).toHaveBeenCalledWith(
			"connection",
			"bucket",
			"notes.txt",
			expect.objectContaining({ name: "renamed.txt", description: "renamed" }),
			false,
			expect.objectContaining({ store }),
		)
		expect(store.state.object).toBe(saved)
	})

	it("restores without mutating the original object", () => {
		const store = createStore(objectSetup)
		const original = {
			...textObject,
			metadata: { source: "original" },
			headers: { "Content-Type": ["text/plain"] },
		}
		store.state.object = original

		store.edit()
		store.updateDraft({ metadata: { source: "edited" } })
		store.state.draft.headers["Content-Type"][0] = "application/json"
		store.restore()

		expect(store.state.editState).toBe(EDIT_STATE.READ)
		expect(store.state.draft).toBeNull()
		expect(store.state.object).toBe(original)
		expect(original.metadata).toEqual({ source: "original" })
		expect(original.headers).toEqual({ "Content-Type": ["text/plain"] })
		expect(apiMocks.update).not.toHaveBeenCalled()
	})
})
