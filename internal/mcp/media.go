package mcp

import (
	"bytes"
	"context"
	"encoding/base64"
	"html"
	"io"
	"net/http"
	"strings"

	"github.com/RevoTale/vikunja-better-ui/internal/service"
	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
)

// Leave room for the JSON envelope inside the transport's 1 MiB limit.
const maxToolMedia = 720 << 10
const sniffBytes = 512

type uploadMediaInput struct {
	TaskID       int64  `json:"taskId"`
	Name         string `json:"name"`
	MIME         string `json:"mime"`
	Data         string `json:"base64"`
	VoiceMessage bool   `json:"voiceMessage,omitempty" jsonschema:"Spoken message. Omit for ordinary audio."`
}

type savedMedia struct {
	AttachmentID int64  `json:"attachmentId"`
	CommentID    int64  `json:"commentId,omitempty"`
	Message      string `json:"message,omitempty"`
}

func uploadMedia(
	ctx context.Context, _ *sdk.CallToolRequest, in uploadMediaInput,
) (*sdk.CallToolResult, savedMedia, error) {
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, savedMedia{}, err
	}
	if len(in.Data) > base64.StdEncoding.EncodedLen(maxToolMedia) {
		return nil, savedMedia{}, errorsForTool("Upload at most 720 KiB per attachment.")
	}
	data, err := base64.StdEncoding.DecodeString(in.Data)
	if err != nil || len(data) == 0 {
		return nil, savedMedia{}, errorsForTool("Supply nonempty base64 file content.")
	}
	if in.VoiceMessage && !isVoiceAudio(data, in.MIME) {
		return nil, savedMedia{}, errorsForTool("A voice message requires supported audio.")
	}
	attachment, err := service.UploadTaskMedia(ctx, c.client, in.TaskID, in.Name, in.MIME,
		int64(len(data)), bytes.NewReader(data))
	if err != nil {
		return nil, savedMedia{}, uncertainWrite("Attachment upload", err)
	}
	out := savedMedia{AttachmentID: attachment.ID}
	if in.VoiceMessage {
		out = postVoice(ctx, c, in, attachment, data)
	}
	return nil, out, nil
}

func isVoiceAudio(data []byte, declared string) bool {
	typ := service.MediaContentType(data[:min(sniffBytes, len(data))], declared)
	return strings.HasPrefix(typ, "audio/") || typ == "application/ogg"
}

func postVoice(
	ctx context.Context, c *caller, in uploadMediaInput, attachment vikunja.TaskAttachment, data []byte,
) savedMedia {
	out := savedMedia{AttachmentID: attachment.ID}
	provider := ""
	if c.transcriber != nil {
		provider = c.transcriber.Revision()
	}
	link := `<a href="` + html.EscapeString(attachment.SourceURL) + `" data-media-kind="audio" data-voice-provider="` +
		provider + `" data-voice-recording="` + html.EscapeString(in.Name) + `"`
	saved, err := c.client.CreateTaskComment(ctx, in.TaskID,
		vikunja.TaskCommentWrite{Comment: link + ">Voice message</a>"})
	if err != nil {
		out.Message = "Audio uploaded. Voice comment unconfirmed. Read discussion before retrying."
		return out
	}
	out.CommentID = saved.ID
	if c.transcriber == nil {
		out.Message = "Voice saved. Transcription provider is unavailable."
		return out
	}
	result := c.transcriber.Transcribe(ctx, provider, in.Name, in.MIME, int64(len(data)), bytes.NewReader(data))
	if result.Message != "" {
		out.Message = result.Message
		return out
	}
	tag, found := voiceOpeningTag(saved.Comment, attachment.SourceURL)
	if !found {
		out.Message = "Voice saved. Reload the comment to verify its attachment link."
		return out
	}
	out.Message = saveVoiceText(ctx, c, saved, in.TaskID, tag.raw, result.Text).Message
	return out
}

type mediaInput struct {
	TaskID       int64 `json:"taskId"`
	AttachmentID int64 `json:"attachmentId"`
}

type mediaContent struct {
	Base64 string `json:"base64"`
}

func readAttachment(
	ctx context.Context, _ *sdk.CallToolRequest, in mediaInput,
) (*sdk.CallToolResult, mediaContent, error) {
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, mediaContent{}, err
	}
	response, err := c.client.AttachmentContent(ctx, in.TaskID, in.AttachmentID, "")
	if err != nil {
		return nil, mediaContent{}, errorsForTool("Check attachment ID, task ID and read access.")
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK || response.ContentLength > maxToolMedia {
		return nil, mediaContent{}, errorsForTool("A complete attachment of at most 720 KiB is required.")
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, maxToolMedia+1))
	if err != nil || len(data) > maxToolMedia {
		return nil, mediaContent{}, errorsForTool("Attachment exceeds the limit or could not be read.")
	}
	return nil, mediaContent{Base64: base64.StdEncoding.EncodeToString(data)}, nil
}

func addMediaTools(server *sdk.Server) {
	addTool(server, writeTool("transcribe_voice", "Return any saved transcript or retry with the saved IDs. "+
		"Pending audio requires the original endpoint and model. If either changed, ask the user to choose "+
		"Retry transcription in Better UI. Saves the text back to the comment when permitted."), transcribeVoice)
	addTool(server, readTool("get_attachment", "Read one authorized attachment as base64, up to 720 KiB."), readAttachment)
	addTool(server, writeTool("upload_attachment", "Attach supported media (up to 720 KiB) to an existing task. "+
		"Set voiceMessage only for a spoken message to post it in discussion and transcribe it. "+
		"Ordinary audio stays a file. Retain returned IDs; never repeat an upload to retry transcription."), uploadMedia)
}
