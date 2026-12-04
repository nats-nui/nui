import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import ObjectsListView from "./ListView"



vi.mock("@/components/cards/FrameworkCard", () => ({
	default: ({ children, actionsRender }: any) => <div>{actionsRender}{children}</div>,
}))

vi.mock("@/icons/cards/BucketsIcon", () => ({
	default: () => null,
}))

vi.mock("@priolo/jack", () => ({
	Button: ({ children }: any) => <button>{children}</button>,
	FindInputHeader: () => null,
	OptionsCmp: () => null,
	VTable: () => <div>OBJECT TABLE</div>,
}))

vi.mock("@priolo/jon", () => ({
	useStore: (store: any) => store.state,
}))

function buildStore(all: unknown[] | null) {
	return {
		state: {
			all,
			linked: null,
			select: null,
			textSearch: null,
		},
		fetchIfVoid: vi.fn(),
		getFiltered: () => all,
		select: vi.fn(),
		setTextSearch: vi.fn(),
		upload: vi.fn(),
	} as any
}

describe("Objects list view", () => {
	it("shows an empty state after loading an object store without objects", () => {
		const markup = renderToStaticMarkup(<ObjectsListView store={buildStore([])} />)

		expect(markup).toContain("EMPTY LIST")
		expect(markup).toContain("UPLOAD")
		expect(markup).not.toContain("OBJECT TABLE")
	})

	it("does not show the empty state before the initial load completes", () => {
		const markup = renderToStaticMarkup(<ObjectsListView store={buildStore(null)} />)

		expect(markup).not.toContain("EMPTY LIST")
		expect(markup).toContain("OBJECT TABLE")
	})
})
