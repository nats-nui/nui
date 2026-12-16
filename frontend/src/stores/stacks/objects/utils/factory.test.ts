import { beforeEach, describe, expect, it, vi } from "vitest"
import type { BucketState } from "@/types/Bucket"
import type { BucketObject } from "@/types/Object"
import { STORAGE } from "@/types/Stream"
import { buildObjectNew } from "./factory"



const buildStoreMock = vi.hoisted(() => vi.fn())

vi.mock("@/stores/docs/utils/factory", () => ({
	buildStore: buildStoreMock,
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

function makeObject(name: string): BucketObject {
	return {
		name,
		bucket: "bucket",
		nuid: "nuid",
		size: 1,
		mtime: "",
		chunks: 1,
	}
}

describe("Objects factory", () => {
	beforeEach(() => {
		buildStoreMock.mockReset()
		buildStoreMock.mockImplementation(state => ({ state }))
	})

	it("keeps the original file name when no duplicate exists", () => {
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })

		const store = buildObjectNew("connection", bucket, file, [makeObject("other.txt")])

		expect(store.state.object.name).toBe("notes.txt")
	})

	it("adds an incremental index before the extension when the name already exists", () => {
		const file = new File(["hello"], "notes.txt", { type: "text/plain" })

		const store = buildObjectNew("connection", bucket, file, [
			makeObject("notes.txt"),
			makeObject("notes_1.txt"),
		])

		expect(store.state.object.name).toBe("notes_2.txt")
	})

	it("adds an incremental index for files without extension and dotfiles", () => {
		const readme = new File(["hello"], "README")
		const dotfile = new File(["hello"], ".env")

		const readmeStore = buildObjectNew("connection", bucket, readme, [makeObject("README")])
		const dotfileStore = buildObjectNew("connection", bucket, dotfile, [makeObject(".env")])

		expect(readmeStore.state.object.name).toBe("README_1")
		expect(dotfileStore.state.object.name).toBe(".env_1")
	})
})
