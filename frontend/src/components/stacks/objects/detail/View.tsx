import FrameworkCard from "@/components/cards/FrameworkCard"
import BucketIcon from "@/icons/cards/BucketIcon"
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

	useStore(store)
	useStore(store.state.group)

	useEffect(() => {
		store.fetchIfVoid()
	}, [])

	return <FrameworkCard
		className={cardCls("buckets", true)}
		icon={<BucketIcon />}
		store={store}
		actionsRender={<Actions store={store} />}
	>
		<Form store={store} />
		<AlertDialog store={store} />
	</FrameworkCard>
}

export default ObjectDetailView
