import FrameworkCard from "@/components/cards/FrameworkCard"
import BucketsIcon from "@/icons/cards/BucketsIcon"
import { ObjectsStore } from "@/stores/stacks/objects"
import { cardCls } from "@/themes"
import { CnnObject } from "@/types/Object"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { FindInputHeader, OptionsCmp, VTable } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import dayjs from "dayjs"
import { FunctionComponent, useEffect } from "react"



interface Props {
	store?: ObjectsStore
}

const ObjectsListView: FunctionComponent<Props> = ({
	store: objectsSo,
}) => {

	const objectsSa = useStore(objectsSo)

	useEffect(() => {
		objectsSo.fetchIfVoid()
	}, [])

	const handleSelect = (object: CnnObject) => objectsSo.select(object.name)

	const objects = objectsSo.getFiltered() ?? []
	const deletedColumn = objects.some(object => object.deleted)

	return <FrameworkCard
		className={cardCls("buckets")}
		icon={<BucketsIcon />}
		styleBody={{ padding: 0 }}
		store={objectsSo}
		actionsRender={<>
			<OptionsCmp
				style={{ marginLeft: 5, backgroundColor: "rgba(255,255,255,.4)" }}
				store={objectsSo}
			/>
			<FindInputHeader
				value={objectsSa.textSearch}
				onChange={text => objectsSo.setTextSearch(text)}
			/>
		</>}
	>
		<VTable
			items={objects}
			props={[
				{
					label: "SIZE",
					getShow: (object: CnnObject) => formatNumber(object.size),
					getValue: (object: CnnObject) => object.size,
					flex: .7,
				},
				{
					label: "MODIFIED",
					getShow: (object: CnnObject) => dateShow(object.mtime),
					getValue: (object: CnnObject) => dayjs(object.mtime).valueOf(),
				},
				{
					label: "CHUNKS",
					getValue: (object: CnnObject) => object.chunks,
					flex: .5,
				},
				...(deletedColumn ? [{
					label: "DELETED",
					getShow: (object: CnnObject) => object.deleted ? "YES" : "NO",
					getValue: (object: CnnObject) => object.deleted ? 1 : 0,
					flex: .5,
				}] : []),
			]}
			propMain={{ getValue: (object: CnnObject) => object.name }}
			selectId={objectsSa.select}
			onSelectChange={handleSelect}
			getId={(object: CnnObject) => object.name}
		/>
	</FrameworkCard>
}

export default ObjectsListView
