import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { EDIT_STATE } from "@/types"
import type { BucketState } from "@/types/Bucket"
import { STORAGE } from "@/types/Stream"
import objectSetup, { PREVIEW_STATE } from "./detail"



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

describe("Object detail store", () => {
	beforeEach(() => {
		apiMocks.get.mockReset()
		apiMocks.download.mockReset()
		apiMocks.update.mockReset()
		apiMocks.upload.mockReset()
	})

	it("loads object metadata and its content", async () => {
		const store = createStore(objectSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.object = textObject
		const blob = new Blob(["hello"], { type: "text/plain" })
		apiMocks.get.mockResolvedValue(textObject)
		apiMocks.download.mockResolvedValue(blob)

		await store.fetch()

		expect(store.state.object).toBe(textObject)
		expect(store.state.previewBlob).toBe(blob)
		expect(apiMocks.download).toHaveBeenCalledWith(
			"connection",
			"bucket",
			"notes.txt",
			false,
			expect.objectContaining({ loading: false, noError: true }),
		)
	})

	it("uploads a new file before saving its metadata", async () => {
		const store = createStore(objectSetup)
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })
		const object = {
			...textObject,
			description: "uploaded note",
			metadata: { source: "test" },
		}
		const saved = { ...object, nuid: "saved-nuid", size: file.size }
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.setObject(object)
		store.setUploadFile(file)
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
		expect(store.state.object).toEqual(saved)
		expect(store.state.editState).toBe(EDIT_STATE.READ)
		expect(apiMocks.upload.mock.invocationCallOrder[0])
			.toBeLessThan(apiMocks.update.mock.invocationCallOrder[0])
	})

	it("uploads a replacement file before updating existing metadata", async () => {
		const store = createStore(objectSetup)
		const file = new File(["updated"], "notes.txt", { type: "text/plain" })
		const object = { ...textObject, description: "updated content" }
		const saved = { ...object, size: file.size, digest: "new-digest" }
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.setObject(object)
		store.setEditState(EDIT_STATE.EDIT)
		store.setUploadFile(file)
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
			expect.objectContaining({ name: "notes.txt", description: "updated content" }),
			false,
			expect.objectContaining({ store }),
		)
		expect(apiMocks.upload.mock.invocationCallOrder[0])
			.toBeLessThan(apiMocks.update.mock.invocationCallOrder[0])
		expect(store.state.object).toBe(saved)
		expect(store.state.editState).toBe(EDIT_STATE.READ)
	})

})
