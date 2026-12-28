import { Message } from "@/types/Message"
import { createStore } from "@priolo/jon"
import { beforeEach, describe, expect, it, vi } from "vitest"
import setup, { StreamMessagesStore } from "./messages"

const api = vi.hoisted(() => ({ messages: vi.fn(), messageRemove: vi.fn() }))
vi.mock("@/api/streams", () => ({ default: api }))
vi.mock("@/stores/docs/utils/factory", () => ({ buildMessageDetail: vi.fn() }))
vi.mock("@/stores/log/utils", () => ({ MESSAGE_TYPE: {} }))
vi.mock("@/stores/stacks/viewBase", () => ({ default: { state: {}, getters: {}, actions: {}, mutators: {} } }))
vi.mock("../loadBase", () => ({ default: { state: {}, getters: {}, actions: { fetch: vi.fn() }, mutators: {} } }))
vi.mock("../editorBase", () => ({ default: { state: {}, getters: {}, actions: {}, mutators: {} } }))
vi.mock("@/utils/editor", () => ({ MSG_FORMAT: { JSON: "json" } }))

const SUBJECT = "orders.source-a.2024-01-15"
const FIRST_SEQ = 10
const LAST_SEQ = 1000

const msg = (seqNum: number) => ({ seqNum, subject: SUBJECT, payload: "" }) as Message
const sentFilter = () => api.messages.mock.lastCall[2]
const seqs = (store: StreamMessagesStore) => store.state.messages.map(m => m.seqNum)

describe("stream messages filter", () => {
	let store: StreamMessagesStore

	beforeEach(() => {
		api.messages.mockReset().mockResolvedValue([])
		store = createStore(setup) as StreamMessagesStore
		Object.assign(store.state, {
			connectionId: "connection",
			stream: { config: { name: "stream" }, state: { firstSeq: FIRST_SEQ, lastSeq: LAST_SEQ } },
			messages: [msg(LAST_SEQ)],
			subjectsCustom: [],
			filter: { subjects: [], interval: 50, startSeq: LAST_SEQ, startTime: null },
		})
	})

	it("looks backward from the end when START was left on the last message", async () => {
		api.messages.mockResolvedValue([msg(20), msg(21)])

		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: LAST_SEQ })

		expect(sentFilter()).toMatchObject({ subjects: [SUBJECT], startSeq: LAST_SEQ, interval: -50 })
		expect(seqs(store)).toEqual([20, 21])
		expect(store.state.filter.interval).toBe(50)
	})

	it("looks backward from the end when START is empty", async () => {
		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: null })

		expect(sentFilter()).toMatchObject({ startSeq: LAST_SEQ, interval: -50 })
	})

	it("looks forward from a START chosen by the user", async () => {
		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: FIRST_SEQ })

		expect(sentFilter()).toMatchObject({ startSeq: FIRST_SEQ, interval: 50 })
	})

	it("looks forward from TIME START", async () => {
		const startTime = "2024-01-15T00:00:00Z"

		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: LAST_SEQ, byTime: true, startTime })

		expect(sentFilter()).toMatchObject({ byTime: true, startTime, interval: 50 })
	})

	it("can load in both directions when the filtered list is empty", async () => {
		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: 500 })
		expect(seqs(store)).toEqual([])

		api.messages.mockResolvedValue([msg(400)])
		await store.fetchPrev()
		expect(sentFilter()).toMatchObject({ subjects: [SUBJECT], startSeq: 500, interval: -50 })
		expect(seqs(store)).toEqual([400])

		store.setMessages([])
		api.messages.mockResolvedValue([msg(600)])
		await store.fetchNext()
		expect(sentFilter()).toMatchObject({ subjects: [SUBJECT], startSeq: 500, interval: 50 })
		expect(seqs(store)).toEqual([600])
	})

	it("keeps TIME START when loading newer messages into an empty list", async () => {
		const startTime = "2024-01-15T00:00:00Z"
		await store.filterApply({ subjects: [SUBJECT], interval: 50, startSeq: 500, byTime: true, startTime })

		await store.fetchNext()
		expect(sentFilter()).toMatchObject({ byTime: true, startTime, interval: 50 })

		await store.fetchPrev()
		expect(sentFilter()).toMatchObject({ startSeq: LAST_SEQ, interval: -50 })
		expect(sentFilter().byTime).toBeFalsy()
	})

	it("stays backward near the start of the stream, so loaded messages are not repeated", async () => {
		store.setFilter({ subjects: [SUBJECT], interval: 50, startSeq: LAST_SEQ })
		store.setMessages([msg(31), msg(60)])

		await store.fetchPrev()

		expect(sentFilter()).toMatchObject({ startSeq: 30, interval: -50 })
	})

	it("loads the very first message of the stream, then stops", async () => {
		store.setMessages([msg(FIRST_SEQ + 1)])
		api.messages.mockResolvedValue([msg(FIRST_SEQ)])

		await store.fetchPrev()
		expect(seqs(store)).toEqual([FIRST_SEQ, FIRST_SEQ + 1])

		await store.fetchPrev()
		expect(api.messages).toHaveBeenCalledTimes(1)
	})
})
