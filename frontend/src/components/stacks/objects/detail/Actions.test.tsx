import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { EDIT_STATE } from "@/types"
import Actions from "./Actions"



vi.mock("@priolo/jack", () => ({
	Button: ({ children }: any) => <button>{children}</button>,
	IconButton: ({ children }: any) => <button>{children}</button>,
	OptionsCmp: () => null,
	TooltipWrapCmp: ({ children }: any) => <>{children}</>,
}))

vi.mock("@priolo/jon", () => ({
	useStore: () => null,
}))

vi.mock("@/icons/DownloadIcon", () => ({
	default: () => null,
}))

function buildStore(deleted: boolean) {
	return {
		state: {
			object: { deleted },
			editState: EDIT_STATE.READ,
		},
		download: () => {},
		delete: () => {},
		setEditState: () => {},
	} as any
}

describe("Object detail actions", () => {
	it("hides edit and delete actions for deleted objects", () => {
		const markup = renderToStaticMarkup(<Actions store={buildStore(true)} />)

		expect(markup).not.toContain("EDIT")
		expect(markup).not.toContain("DELETE")
	})

	it("shows edit and delete actions for active objects", () => {
		const markup = renderToStaticMarkup(<Actions store={buildStore(false)} />)

		expect(markup).toContain("EDIT")
		expect(markup).toContain("DELETE")
	})
})
