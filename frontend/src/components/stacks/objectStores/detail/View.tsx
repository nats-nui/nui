import LinkButton from "@/components/buttons/LinkButton"
import FrameworkCard from "@/components/cards/FrameworkCard"
import ToggleMaxBytesCmp from "@/components/input/ToggleMaxBytesCmp"
import ToggleMaxTimeCmp from "@/components/input/ToggleMaxTimeCmp"
import RowButton from "@/components/rows/RowButton"
import ObjectStoreIcon from "@/icons/cards/ObjectStoreIcon"
import ConfigIcon from "@/icons/cards/ConfigIcon"
import ObjectsIcon from "@/icons/cards/ObjectsIcon"
import { ObjectStoreDetailStore } from "@/stores/stacks/objectStores/detail"
import { cardCls } from "@/themes"
import { DOC_TYPE, EDIT_STATE } from "@/types"
import { ObjectStoreConfig } from "@/types/ObjectStore"
import { STORAGE } from "@/types/Stream"
import { formatNumber } from "@/utils/string"
import { Button, IconButton, IconToggle, ListDialog, NumberInput, OptionsCmp, StringUpRow, TextInput, TitleAccordion } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent, useEffect } from "react"



interface Props {
	store?: ObjectStoreDetailStore
}

const ObjectStoreDetailView: FunctionComponent<Props> = ({
	store
}) => {

	// STORES
	const state = useStore(store)
	useStore(store.state.group)

	// HOOKS
	useEffect(() => { store.fetchIfVoid() }, [])

	// RENDER
	const config = state.objectStore?.config
	const read = state.editState == EDIT_STATE.READ
	const isNew = state.editState == EDIT_STATE.NEW
	const configOpen = state.linked?.state.type == DOC_TYPE.JSON_CONFIG
	const change = (patch: Partial<ObjectStoreConfig>) => store.setConfig({ ...config, ...patch })
	const configButton = <IconButton select={configOpen} onClick={() => store.openJsonConfig()}><ConfigIcon style={{ width: 14, height: 14 }} /></IconButton>

	return <FrameworkCard
		store={store}
		className={cardCls("objectstores", true)}
		icon={<ObjectStoreIcon />}
		actionsRender={read ? <>
			<OptionsCmp style={{ marginLeft: 5 }} store={store} />
			<div style={{ flex: 1 }} />
			{config && <Button onClick={() => store.setEditState(EDIT_STATE.EDIT)}>EDIT</Button>}
		</> : <>
			<Button onClick={() => store.save()}>{isNew ? "CREATE" : "SAVE"}</Button>
			<Button onClick={() => store.restore()}>CANCEL</Button>
			{configButton}
		</>}
		iconizedRender={read && <div className="lyt-v lyt-v-btts">
			<LinkButton
				icon={<ObjectsIcon />}
				tooltip="OBJECTS"
				className="jack-focus-1"
				selected={store.getObjectsOpen()} onClick={() => store.openObjects()}
			/>
		</div>}
	>

		{read && <RowButton
			icon={<ObjectsIcon className="small-icon" />}
			label="OBJECTS"
			className="jack-focus-1"
			selected={store.getObjectsOpen()} onClick={() => store.openObjects()}
		/>}

		{config && <div className="jack-lyt-form">

			{read && <TitleAccordion title="STATS">
				<div className="lyt-v"><div className="jack-lbl-prop">SIZE</div><div className="jack-lbl-readonly">{formatNumber(state.objectStore.size)}</div></div>
				<div className="lyt-v"><div className="jack-lbl-prop">SEALED</div><div className="jack-lbl-readonly">{state.objectStore.sealed ? "YES" : "NO"}</div></div>
			</TitleAccordion>}

			<TitleAccordion title="BASE">

				<div className="lyt-v">
					<div className="jack-lbl-prop">NAME</div>
					<TextInput value={config.bucket} readOnly={!isNew} onChange={bucket => change({ bucket })} />
				</div>

				<div className="lyt-v">
					<div className="jack-lbl-prop">DESCRIPTION</div>
					<TextInput multiline rows={2} value={config.description} readOnly={read} onChange={description => change({ description })} />
				</div>

				<div className="lyt-v">
					<div className="jack-lbl-prop">STORAGE</div>
					<ListDialog store={store} width={80}
						select={Object.values(STORAGE).indexOf(config.storage ?? STORAGE.FILE)}
						items={Object.values(STORAGE)}
						RenderRow={StringUpRow} readOnly={read || !isNew}
						onSelect={index => change({ storage: Object.values(STORAGE)[index] })}
					/>
				</div>

			</TitleAccordion>

			<TitleAccordion title="LIMITS">
				<ToggleMaxTimeCmp store={store} label="MAX AGE" value={config.maxAge ?? 0} desiredDefault={0} initDefault={1}
					readOnly={read} onChange={maxAge => change({ maxAge })} />
				<ToggleMaxBytesCmp store={store} label="MAX BYTES" value={config.maxBytes ?? 0} desiredDefault={0} initDefault={1}
					readOnly={read} onChange={maxBytes => change({ maxBytes })} />
				<div className="lyt-v"><div className="jack-lbl-prop">REPLICAS</div>
					<NumberInput value={config.numReplicas ?? 1} readOnly={read} onChange={numReplicas => change({ numReplicas: Number(numReplicas) })} /></div>
				<div className="jack-cmp-h"><IconToggle check={!!config.compression} readOnly={read}
					onChange={compression => change({ compression })} /><div className="jack-lbl-prop">COMPRESSION</div></div>
			</TitleAccordion>

		</div>}
	</FrameworkCard>
}

export default ObjectStoreDetailView
