import { createStore } from "@priolo/jon"
import { expect, it, vi } from "vitest"
import setup from "."
import { socketPool } from "@/plugins/SocketService/pool"
import cnnSo from "@/stores/connections"
import { CNN_STATUS } from "@/types/Connection"

vi.mock("@priolo/jack", () => ({
	docsSo: { getAllCards: () => [{ state: { connectionId: "test" } }] },
	utils: { forEachViews: (cards, matches) => cards.find(matches) },
}))
vi.mock("@/plugins/SocketService/utils.js", () => ({ optionsDefault: {} }))
vi.mock("@/stores/connections", () => ({
	default: { getById: vi.fn(), update: vi.fn() },
}))
vi.mock("@/stores/log/index.js", () => ({ default: { add: vi.fn() } }))
vi.mock("@/stores/docs/utils/factory", () => ({}))
vi.mock("@/stores/stacks/viewBase", () => ({ default: { state: {}, actions: {}, getters: {} } }))

class TestSocket {
	static OPEN = 1
	static CLOSED = 3

	readyState = 0
	onopen: () => void
	onclose: (event: { currentTarget: TestSocket }) => void
	onmessage: (event: { data: string }) => void
	send = vi.fn()

	open() {
		this.readyState = TestSocket.OPEN
		this.onopen()
	}

	close() {
		this.readyState = TestSocket.CLOSED
		this.onclose({ currentTarget: this })
	}
}

it("replays the latest selection once and continues receiving messages after reconnect", () => {
	vi.useFakeTimers()
	vi.stubGlobal("WebSocket", TestSocket)
	const store = createStore(setup)
	store.state.uuid = "reconnect-test"
	store.state.connectionId = "test"
	store.setSubscriptions([{ subject: "orders.created" }])
	try {
		store.connect()
		const service = socketPool.getById(store.getSocketServiceId())
		const first = service.websocket as unknown as TestSocket
		first.open()
		expect(cnnSo.update).toHaveBeenLastCalledWith({ id: "test", status: CNN_STATUS.RECONNECTING })
		expect(first.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify({
			type: "subscriptions_req", payload: { subjects: ["orders.created"] },
		}))

		first.close()
		store.setSubscriptions([{ subject: "orders.shipped" }])
		store.sendSubscriptions()
		expect(first.send).toHaveBeenCalledTimes(1)

		vi.advanceTimersByTime(3000)
		const second = service.websocket as unknown as TestSocket
		expect(second).not.toBe(first)
		second.open()
		expect(second.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify({
			type: "subscriptions_req", payload: { subjects: ["orders.shipped"] },
		}))
		const data = JSON.stringify({
			type: "nats_msg", payload: { subject: "orders.shipped", payload: btoa("shipped") },
		})
		second.onmessage({ data })
		expect(store.state.messages[store.state.messages.length - 1]).toMatchObject({
			subject: "orders.shipped", payload: "shipped",
		})

		store.disconnect()
		second.onmessage({ data })
		expect(store.state.messages.filter(message => message.subject == "orders.shipped")).toHaveLength(1)
		store.connect()
		vi.advanceTimersByTime(2000)
		expect(service.websocket).toBe(second)
		second.onmessage({ data })
		expect(store.state.messages.filter(message => message.subject == "orders.shipped")).toHaveLength(2)

		store.disconnect()
		vi.mocked(cnnSo.update).mockClear()
		vi.advanceTimersByTime(2000)
		expect(socketPool.getById(store.getSocketServiceId())).toBeUndefined()
		expect(second.readyState).toBe(TestSocket.CLOSED)
		expect(cnnSo.update).not.toHaveBeenCalled()
	} finally {
		socketPool.destroyForce(store.getSocketServiceId())
		vi.useRealTimers()
		vi.unstubAllGlobals()
	}
})

it("keeps the shared profile status when a private Messages socket opens and closes", () => {
	vi.useFakeTimers()
	vi.stubGlobal("WebSocket", TestSocket)
	const globalKey = "global::test", messagesKey = "msg::test"
	try {
		const shared = socketPool.getOrConnect(globalKey, "test").websocket as unknown as TestSocket
		shared.open()
		shared.onmessage({ data: JSON.stringify({ type: "connection_status", payload: { status: CNN_STATUS.CONNECTED } }) })
		expect(cnnSo.update).toHaveBeenLastCalledWith({ id: "test", status: CNN_STATUS.CONNECTED })
		vi.mocked(cnnSo.update).mockClear()

		const messages = socketPool.getOrConnect(messagesKey, "test").websocket as unknown as TestSocket
		messages.open()
		messages.onmessage({ data: JSON.stringify({ type: "connection_status", payload: { status: CNN_STATUS.DISCONNECTED } }) })
		messages.close()
		socketPool.destroy(messagesKey, { shared: false })
		vi.advanceTimersByTime(2000)
		expect(socketPool.getById(messagesKey)).toBeUndefined()
		expect(shared.readyState).toBe(TestSocket.OPEN)
		expect(cnnSo.update).not.toHaveBeenCalled()
	} finally {
		socketPool.destroyForce(messagesKey)
		socketPool.destroyForce(globalKey)
		vi.useRealTimers()
		vi.unstubAllGlobals()
	}
})
