import LinkButton from "@/components/buttons/LinkButton"
import FrameworkCard from "@/components/cards/FrameworkCard"
import RowButton from "@/components/rows/RowButton"
import SendIcon from "@/icons/SendIcon"
import SyncIcon from "@/icons/SyncIcon"
import BucketsIcon from "@/icons/cards/BucketsIcon"
import ObjectStoresIcon from "@/icons/cards/ObjectStoresIcon"
import ConnectionIcon from "@/icons/cards/ConnectionIcon"
import MessagesIcon from "@/icons/cards/MessagesIcon"
import MetricsIcon from "@/icons/cards/MetricsIcon"
import StreamsIcon from "@/icons/cards/StreamsIcon"
import FindIcon from "@/icons/FindIcon"
import { CnnDetailStore } from "@/stores/stacks/connection/detail"
import { EDIT_STATE } from "@/types"
import { IconButton, TooltipWrapCmp } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent } from "react"
import { cardCls } from "@/themes"
import ActionsCmp from "./Actions"
import ConnectionDetailForm from "./Form"



interface Props {
	store?: CnnDetailStore
}

const CnnDetailView: FunctionComponent<Props> = ({
	store: cnnDetailSo,
}) => {

	// STORE
	useStore(cnnDetailSo.state.group)
	const cnnDetailSa = useStore(cnnDetailSo)
	//const cnnSa = useStore(cnnSo)

	// HOOKs

	// HANDLER
	const handleMessagesClick = () => cnnDetailSo.openMessages()
	const handleSubjectsClick = () => cnnDetailSo.openSubjects()
	const handleSyncClick = () => cnnDetailSo.openSync()
	const handleStreamsClick = () => cnnDetailSo.openStreams()
	const handleBucketsClick = () => cnnDetailSo.openBuckets()
	const handleObjectStoresClick = () => cnnDetailSo.openObjectStores()
	const handleMetricsClick = () => cnnDetailSo.openMetrics()
	const handleSendClick = (e: React.MouseEvent) => {
		e.stopPropagation()
		cnnDetailSo.openMessageSend()
	}

	// RENDER
	const isMessageOpen = cnnDetailSo.getMessagesOpen()
	const isSubjectsOpen = !!cnnDetailSo.getSubjectsCard()
	const isSyncOpen = cnnDetailSo.getSyncOpen()
	const isStreamsOpen = cnnDetailSo.getStreamsOpen()
	const isBucketsOpen = cnnDetailSo.getBucketsOpen()
	const isObjectStoresOpen = cnnDetailSo.getObjectStoresOpen()
	const isMetricsOpen = cnnDetailSo.getMetricsOpen()
	const isNew = cnnDetailSa.editState == EDIT_STATE.NEW
	const inRead = cnnDetailSa.editState == EDIT_STATE.READ

	const ButtonSend = <TooltipWrapCmp content="SEND A MESSAGE">
		<IconButton onClick={handleSendClick}><SendIcon /></IconButton>
	</TooltipWrapCmp>

	return <FrameworkCard
		className={cardCls("connections", true)}
		icon={<ConnectionIcon />}
		store={cnnDetailSo}
		actionsRender={<ActionsCmp store={cnnDetailSo} />}
		iconizedRender={
			<div className="lyt-v lyt-v-btts">
				<LinkButton
					className="jack-focus-1"
					icon={<MessagesIcon />}
					tooltip="MESSAGES"
					selected={isMessageOpen}
					onClick={handleMessagesClick}
					renderExtra={ButtonSend}
				/>
				<LinkButton
					className="jack-focus-2"
					icon={<SyncIcon />}
					tooltip="REQUEST / REPLY"
					selected={isSyncOpen}
					onClick={handleSyncClick}
				/>
				<LinkButton
					className="jack-focus-3"
					icon={<StreamsIcon />}
					tooltip="STREAMS"
					selected={isStreamsOpen}
					onClick={handleStreamsClick}
				/>
				<LinkButton
					className="jack-focus-4"
					icon={<BucketsIcon />}
					tooltip="BUCKETS"
					selected={isBucketsOpen}
					onClick={handleBucketsClick}
				/>
				<LinkButton
					className="jack-focus-5"
					icon={<ObjectStoresIcon />}
					tooltip="OBJECT-STORE"
					selected={isObjectStoresOpen}
					onClick={handleObjectStoresClick}
				/>
				<LinkButton
					className="jack-focus-6"
					icon={<MetricsIcon />}
					tooltip="METRICS"
					selected={isMetricsOpen}
					onClick={handleMetricsClick}
				/>
				<LinkButton
					className="jack-focus-6"
					icon={<FindIcon width={24} height={24} />}
					tooltip="SUBJECTS"
					selected={isSubjectsOpen}
					onClick={handleSubjectsClick}
				/>
			</div>
		}
	>
		{inRead && <>
			<RowButton
				className="jack-focus-1"
				icon={<MessagesIcon className="small-icon" />}
				label="MESSAGES"
				selected={isMessageOpen}
				onClick={handleMessagesClick}
				renderEnd={ButtonSend}
			/>
			<RowButton
				className="jack-focus-2"
				icon={<SyncIcon className="small-icon" />}
				label="REQUEST / REPLY"
				selected={isSyncOpen}
				onClick={handleSyncClick}
			/>
			<RowButton
				className="jack-focus-3"
				icon={<StreamsIcon className="small-icon" />}
				label="STREAMS"
				selected={isStreamsOpen}
				onClick={handleStreamsClick}
			/>
			<RowButton
				className="jack-focus-4"
				icon={<BucketsIcon className="small-icon" />}
				label="BUCKETS"
				selected={isBucketsOpen}
				onClick={handleBucketsClick}
			/>
			<RowButton
				className="jack-focus-5"
				icon={<ObjectStoresIcon className="small-icon" />}
				label="OBJECT STORES"
				selected={isObjectStoresOpen}
				onClick={handleObjectStoresClick}
			/>
			<RowButton style={{ marginBottom: 12 }}
				className="jack-focus-6"
				icon={<MetricsIcon className="small-icon" />}
				label="METRICS"
				selected={isMetricsOpen}
				onClick={handleMetricsClick}
			/>
			<RowButton style={{ marginBottom: 12 }}
				className="jack-focus-6"
				icon={<FindIcon className="small-icon" />}
				label="SUBJECTS"
				selected={isSubjectsOpen}
				onClick={handleSubjectsClick}
			/>
		</>}

		<ConnectionDetailForm
			cnnDetailSo={cnnDetailSo}
		/>

	</FrameworkCard>
}

export default CnnDetailView
