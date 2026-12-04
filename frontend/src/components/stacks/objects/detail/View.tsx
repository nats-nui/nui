import FrameworkCard from "@/components/cards/FrameworkCard"
import ObjectIcon from "@/icons/cards/ObjectIcon"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { cardCls } from "@/themes"
import { AlertDialog } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent, useEffect } from "react"
import Actions from "./Actions"
import Form from "./Form"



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
		store.fetch()
	}, [])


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
