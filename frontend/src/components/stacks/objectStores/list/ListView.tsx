import FrameworkCard from "@/components/cards/FrameworkCard"
import ObjectStoresIcon from "@/icons/cards/ObjectStoresIcon"
import { ObjectStoresStore } from "@/stores/stacks/objectStores"
import { ObjectStoreDetailStore } from "@/stores/stacks/objectStores/detail"
import { cardCls } from "@/themes"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { ObjectStoreState } from "@/types/ObjectStore"
import { formatNumber } from "@/utils/string"
import { AlertDialog, Button, FindInputHeader, OptionsCmp, VTable } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent, useEffect } from "react"



interface Props {
	store?: ObjectStoresStore
}

const ObjectStoresListView: FunctionComponent<Props> = ({
	store
}) => {


	// STORES
	const state = useStore(store)
	useStore(store.state.group)


	// HOOKS
	useEffect(() => { store.fetchIfVoid() }, [])


	// RENDER
	const isNew = state.linked?.state.type == DOC_TYPE.OBJECT_STORE
		&& (state.linked as ObjectStoreDetailStore).state.editState == EDIT_STATE.NEW

	return <FrameworkCard
		store={store}
		styleBody={{ padding: 0 }}
		className={cardCls("objectstores")}
		icon={<ObjectStoresIcon />}
		actionsRender={<>
			<OptionsCmp style={{ marginLeft: 5, backgroundColor: "rgba(255,255,255,.4)" }} store={store} />
			<FindInputHeader value={state.textSearch} onChange={text => store.setTextSearch(text)} />
			{!!state.select && <Button onClick={() => store.delete()}>DELETE</Button>}
			<Button select={isNew} onClick={() => store.create()}>NEW</Button>
		</>}
	>

		<VTable
			items={store.getFiltered() ?? []}
			props={[
				{ label: "SIZE", getValue: item => item.size, getShow: item => formatNumber(item.size) },
				{ label: "REPLICAS", getValue: item => item.replicas },
				{ label: "STORAGE", getValue: item => item.storageType },
			]}
			propMain={{ getValue: item => item.bucket }}
			selectId={state.select}
			onSelectChange={(item: ObjectStoreState) => store.select(item.bucket)}
			getId={(item: ObjectStoreState) => item.bucket}
		/>

		<AlertDialog store={store} />
		
	</FrameworkCard>
}

export default ObjectStoresListView
