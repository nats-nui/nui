import { act, create } from "react-test-renderer"
import { expect, it, vi } from "vitest"
import type { StreamMessagesStore } from "@/stores/stacks/streams/messages"
import FilterDialog from "./FilterDialog"

vi.mock("@priolo/jon", () => ({ useStore: store => store.state }))
vi.mock("@priolo/jack", () => ({
	Button: "button",
	DateTimeInput: "date-time-input",
	Dialog: "section",
	EditList: "div",
	EditStringRow: "div",
	ListMultiWithFilter: "div",
	NumberInput: "number-input",
	TitleAccordion: "div",
}))

it("only shows the starting point editor for the selected filter mode", () => {
	const store = {
		state: {
			filtersOpen: true,
			filter: { subjects: ["orders.packed"], interval: 1 },
			stream: { state: { firstSeq: 1, lastSeq: 6 } },
		},
	} as StreamMessagesStore
	let view: ReturnType<typeof create>
	act(() => { view = create(<FilterDialog store={store} />) })
	const modes = () => view.root.findAllByType("input")
	const editors = () => [
		view.root.findAllByType("number-input").length,
		view.root.findAllByType("date-time-input").length,
	]
	try {
		expect(modes()[0].props.checked).toBe(true)
		expect(editors()).toEqual([1, 0])
		act(() => modes()[1].props.onChange())
		expect(editors()).toEqual([2, 0])
		act(() => modes()[2].props.onChange())
		expect(editors()).toEqual([1, 1])
		act(() => modes()[0].props.onChange())
		expect(editors()).toEqual([1, 0])
	} finally {
		act(() => view.unmount())
	}
})
