import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import objectsApi from "@/api/objects"
import type { BucketState } from "@/types/Bucket"
import { STORAGE } from "@/types/Stream"
import objectsSetup from "."



const factoryMocks = vi.hoisted(() => ({
	buildObject: vi.fn(),
	buildObjectNew: vi.fn(),
}))

const viewSetupMock = vi.hoisted(() => ({
	state: {},
	getters: {
		getSerialization: () => ({}),
	},
	actions: {
		setSerialization: vi.fn(),
	},
	mutators: {
		setSnackbar: vi.fn(),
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
		index: vi.fn(),
	},
}))

vi.mock("@/stores/connections", () => ({
	default: {
		getById: vi.fn(),
	},
}))

vi.mock("./utils/factory", () => ({
	buildObject: factoryMocks.buildObject,
	buildObjectNew: factoryMocks.buildObjectNew,
}))

const bucket: BucketState = {
	bucket: "bucket",
	values: 0,
	history: 1,
	ttl: 0,
	backingStore: STORAGE.FILE,
	bytes: 0,
	compressed: false,
}

describe("Objects list store", () => {
	beforeEach(() => {
		factoryMocks.buildObject.mockReset()
		factoryMocks.buildObjectNew.mockReset()
		vi.mocked(objectsApi.index).mockReset().mockResolvedValue([])
	})

	it("reloads objects when the deleted-object filter changes", async () => {
		const store = createStore(objectsSetup)
		store.state.connectionId = "connection"
		store.state.bucket = bucket

		await store.toggleShowDeleted()
		await store.toggleShowDeleted()

		expect(objectsApi.index).toHaveBeenNthCalledWith(
			1,
			"connection",
			"bucket",
			true,
			{ store, manageAbort: true },
		)
		expect(objectsApi.index).toHaveBeenNthCalledWith(
			2,
			"connection",
			"bucket",
			false,
			{ store, manageAbort: true },
		)
		expect(store.state.showDeleted).toBe(false)
	})

	it("opens a new detail card for an uploaded file", () => {
		const store = createStore(objectsSetup)
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })
		const view = { state: {} }
		const addLink = vi.fn()
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.all = []
		store.state.select = "selected.txt"
		Object.assign(store.state, { group: { addLink } })
		factoryMocks.buildObjectNew.mockReturnValue(view)

		store.upload(file)

		expect(factoryMocks.buildObjectNew).toHaveBeenCalledWith("connection", bucket, file, [])
		expect(addLink).toHaveBeenCalledWith({ view, parent: store, anim: true })
		expect(store.state.select).toBeNull()
	})

	it("passes existing objects to buildObjectNew when uploading a file with an existing name", () => {
		const store = createStore(objectsSetup)
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })
		const view = { state: {} }
		const addLink = vi.fn()
		const existing = [{
			name: "notes.txt",
			bucket: "bucket",
			nuid: "nuid",
			size: 5,
			mtime: "",
			chunks: 1,
		}]
		store.state.connectionId = "connection"
		store.state.bucket = bucket
		store.state.all = existing
		Object.assign(store.state, { group: { addLink } })
		factoryMocks.buildObjectNew.mockReturnValue(view)

		store.upload(file)

		expect(factoryMocks.buildObjectNew).toHaveBeenCalledWith("connection", bucket, file, existing)
		expect(addLink).toHaveBeenCalledWith({ view, parent: store, anim: true })
		expect(viewSetupMock.mutators.setSnackbar).not.toHaveBeenCalled()
	})

	it("replaces the renamed object in the list", () => {
		const store = createStore(objectsSetup)
		const other = {
			name: "other.txt",
			bucket: "bucket",
			nuid: "other",
			size: 1,
			mtime: "",
			chunks: 1,
		}
		store.state.all = [{
			name: "old.txt",
			bucket: "bucket",
			nuid: "old",
			size: 1,
			mtime: "",
			chunks: 1,
		}, other]
		const saved = {
			name: "renamed.txt",
			bucket: "bucket",
			nuid: "old",
			size: 1,
			mtime: "",
			chunks: 1,
		}

		store.update({ object: saved, previousName: "old.txt" })

		expect(store.state.all).toEqual([saved, other])
	})

	it("appends a newly uploaded object", () => {
		const store = createStore(objectsSetup)
		store.state.all = []
		const saved = {
			name: "new.txt",
			bucket: "bucket",
			nuid: "new",
			size: 1,
			mtime: "",
			chunks: 1,
		}

		store.update({ object: saved })

		expect(store.state.all).toEqual([saved])
	})
})
