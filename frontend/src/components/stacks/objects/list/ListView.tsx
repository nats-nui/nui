import FrameworkCard from "@/components/cards/FrameworkCard"
import ObjectsIcon from "@/icons/cards/ObjectsIcon"
import { ObjectsStore } from "@/stores/stacks/objects"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { cardCls } from "@/themes"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { BucketObject } from "@/types/Object"
import { formatNumber } from "@/utils/string"
import { dateShow } from "@/utils/time"
import { Button, FindInputHeader, OptionsCmp, VTable } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import dayjs from "dayjs"
import { ChangeEvent, FunctionComponent, useEffect, useMemo, useRef } from "react"



interface Props {
	store?: ObjectsStore
}

const ObjectsListView: FunctionComponent<Props> = ({
	store: objectsSo,
}) => {


	// STORES
	const objectsSa = useStore(objectsSo)


	// HOOKS
	const fileInput = useRef<HTMLInputElement>(null)
	useEffect(() => {
		objectsSo.fetchIfVoid()
	}, [])
	const objects = useMemo(() => objectsSo.getFiltered(), [objectsSa.textSearch, objectsSa.all]) 


	// HANDLERS
	const handleSelect = (object: BucketObject) => objectsSo.select(object.name)
	const handleUploadClick = () => fileInput.current?.click()
	const handleUploadFile = (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0]
		if (!file) return
		objectsSo.upload(file)
		event.target.value = ""
	}


	// RENDER
	const isNewSelect = objectsSa.linked?.state.type == DOC_TYPE.OBJECT && (objectsSa.linked as ObjectStore).state.editState == EDIT_STATE.NEW

	return <FrameworkCard
		className={cardCls("objects")}
		icon={<ObjectsIcon />}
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
			<Button
				children="DELETED"
				select={objectsSa.showDeleted}
				onClick={() => objectsSo.toggleShowDeleted()}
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
		{objectsSa.all && objects.length == 0
			? <div className="jack-lbl-empty color-fg">EMPTY LIST</div>
			: <VTable
				items={objects}
				props={[
					{
						label: "SIZE",
						getShow: (object: BucketObject) => formatNumber(object.size),
						getValue: (object: BucketObject) => object.size,
						flex: .7,
					},
					{
						label: "MODIFIED",
						getShow: (object: BucketObject) => dateShow(object.mtime),
						getValue: (object: BucketObject) => dayjs(object.mtime).valueOf(),
					},
					{
						label: "CHUNKS",
						getValue: (object: BucketObject) => object.chunks,
						flex: .5,
					}
				]}
				propMain={{
					getValue: (object: BucketObject) => object.name,
					getStyle: (object: BucketObject, isSelected) => 
						object.deleted ? { color: isSelected ? "var(--cmp-select-fg)" : "var(--accent)" } : null,
				}}
				selectId={objectsSa.select}
				onSelectChange={handleSelect}
				getId={(object: BucketObject) => object.name}
			/>
		}
	</FrameworkCard>
}

export default ObjectsListView
