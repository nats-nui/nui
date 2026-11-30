import FrameworkCard from "@/components/cards/FrameworkCard"
import BucketsIcon from "@/icons/cards/BucketsIcon"
import { ObjectsStore } from "@/stores/stacks/objects"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { cardCls } from "@/themes"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { CnnObject } from "@/types/Object"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { Button, FindInputHeader, OptionsCmp, VTable } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import dayjs from "dayjs"
import { ChangeEvent, FunctionComponent, useEffect, useRef } from "react"



interface Props {
	store?: ObjectsStore
}

const ObjectsListView: FunctionComponent<Props> = ({
	store: objectsSo,
}) => {

	const objectsSa = useStore(objectsSo)
	const fileInput = useRef<HTMLInputElement>(null)

	useEffect(() => {
		objectsSo.fetchIfVoid()
	}, [])

	const handleSelect = (object: CnnObject) => objectsSo.select(object.name)
	const handleUploadClick = () => fileInput.current?.click()
	const handleUploadFile = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0]
		if (!file) return
		objectsSo.upload(file)
		event.target.value = ""
	}

	const objects = objectsSo.getFiltered() ?? []
	const deletedColumn = objects.some(object => object.deleted)
	const isNewSelect = objectsSa.linked?.state.type == DOC_TYPE.OBJECT
		&& (objectsSa.linked as ObjectStore).state.editState == EDIT_STATE.NEW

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
			<input
				ref={fileInput}
				type="file"
				hidden
				onChange={handleUploadFile}
			/>
			<Button
				children="UPLOAD"
				select={isNewSelect}
				onClick={handleUploadClick}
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
