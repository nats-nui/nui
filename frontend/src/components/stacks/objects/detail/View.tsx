import FrameworkCard from "@/components/cards/FrameworkCard"
import ObjectIcon from "@/icons/cards/ObjectIcon"
import { ObjectStore, PREVIEW_STATE } from "@/stores/stacks/objects/detail"
import { cardCls } from "@/themes"
import { AlertDialog } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent, useEffect } from "react"
import Actions from "./Actions"
import Form from "./Form"
import { EDIT_STATE } from "@/types"



interface Props {
	store?: ObjectStore
}

const ObjectDetailView: FunctionComponent<Props> = ({
	store,
}) => {


	// STORE
	useStore(store.state.group)


	// HOOKS
	useEffect(() => {
		if (store.state.editState == EDIT_STATE.NEW || store.state.previewState != PREVIEW_STATE.VOID || !store.state.object?.name) return
		store.fetch()
	}, [store, store.state.connectionId, store.state.bucket?.bucket, store.state.object?.name])


	// RENDER
	return <FrameworkCard
		className={cardCls("objects", true)}
		icon={<ObjectIcon />}
		store={store}
		actionsRender={<Actions store={store} />}
	>
		<Form store={store} />
		<AlertDialog store={store} />
	</FrameworkCard>
}

export default ObjectDetailView
