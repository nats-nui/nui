import DownloadIcon from "@/icons/DownloadIcon"
import { ObjectStore } from "@/stores/stacks/objects/detail"
import { EDIT_STATE } from "@/types"
import { Button, CircularLoadingCmp, IconButton, OptionsCmp, TooltipWrapCmp } from "@priolo/jack"
import { useStore } from "@priolo/jon"
import { FunctionComponent } from "react"



interface Props {
	store?: ObjectStore
}

const Actions: FunctionComponent<Props> = ({
	store: objectSo,
}) => {


	// STORE
	useStore(objectSo)


	// HANDLERS
	const handleDownload = () => objectSo.download()
	const handleDelete = () => objectSo.delete()
	const handleEdit = () => objectSo.setEditState(EDIT_STATE.EDIT)
	const handleSave = () => objectSo.save()
	const handleCancel = () => objectSo.restore()


	// RENDER
	if (!objectSo.state.object) return null

	if (objectSo.state.saving) return null

	if (objectSo.state.editState != EDIT_STATE.READ) return <>
		<div style={{ flex: 1 }} />
		<Button
			children="SAVE"
			onClick={handleSave}
		/>
		<Button
			children="CANCEL"
			onClick={handleCancel}
		/>
	</>
	
	const isDeleted = objectSo.state.object.deleted === true

	return <>
		<OptionsCmp
			style={{ marginLeft: 5 }}
			store={objectSo}
		/>

		<div style={{ flex: 1 }} />
		{!isDeleted && <Button onClick={handleEdit}>
			EDIT
		</Button>}

		{!isDeleted && <Button onClick={handleDelete}>
			DELETE
		</Button>}

		{!isDeleted && <TooltipWrapCmp content="DOWNLOAD FILE">
			<IconButton onClick={handleDownload}>
				<DownloadIcon />
			</IconButton>
		</TooltipWrapCmp >}
	</>
}

export default Actions
