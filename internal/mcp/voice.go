package mcp

import (
	"context"
	"html"
	"mime"
	"net/http"
	"strings"

	"github.com/RevoTale/vikunja-better-ui/internal/vikunja"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
	xhtml "golang.org/x/net/html"
)

type voiceInput struct {
	TaskID       int64 `json:"taskId"`
	CommentID    int64 `json:"commentId"`
	AttachmentID int64 `json:"attachmentId"`
}

type voiceOutput struct {
	Text       *string `json:"text,omitempty"`
	Message    string  `json:"message,omitempty"`
	Retryable  bool    `json:"retryable"`
	RetryAfter int     `json:"retryAfterSeconds,omitempty"`
}

func transcribeVoice(
	ctx context.Context, _ *sdk.CallToolRequest, in voiceInput,
) (*sdk.CallToolResult, voiceOutput, error) {
	c, err := requestCaller(ctx)
	if err != nil {
		return nil, voiceOutput{}, err
	}
	comment, err := c.client.TaskComment(ctx, in.TaskID, in.CommentID)
	if err != nil {
		return nil, voiceOutput{}, errorsForTool("Check task, comment and caller access.")
	}
	source := c.client.AttachmentReference(in.TaskID, in.AttachmentID)
	link, ok := voiceOpeningTag(comment.Comment, source)
	if !ok {
		return nil, voiceOutput{}, errorsForTool("Choose the attachment referenced by this voice comment.")
	}
	if link.transcript != nil {
		return nil, voiceOutput{Text: link.transcript}, nil
	}
	if c.transcriber == nil {
		return nil, voiceOutput{}, errorsForTool("Transcription provider is unavailable.")
	}
	if link.provider == "" {
		return nil, voiceOutput{}, errorsForTool("This recording was saved without a transcription provider.")
	}
	if link.provider != c.transcriber.Revision() {
		return nil, voiceOutput{}, errorsForTool("Transcription configuration changed. Open the voice comment in Better UI " +
			"and choose Retry transcription to approve the current provider.")
	}
	response, err := c.client.AttachmentContent(ctx, in.TaskID, in.AttachmentID, "")
	if err != nil {
		return nil, voiceOutput{}, errorsForTool("Check read access to the voice attachment.")
	}
	defer func() { _ = response.Body.Close() }()
	if response.StatusCode != http.StatusOK {
		return nil, voiceOutput{}, errorsForTool("Voice attachment could not be read.")
	}
	_, params, _ := mime.ParseMediaType(response.Header.Get("Content-Disposition"))
	name := params["filename"]
	if name == "" {
		name = "voice.wav"
	}
	result := c.transcriber.Transcribe(ctx, link.provider, name, response.Header.Get("Content-Type"),
		response.ContentLength, response.Body)
	if result.Message != "" {
		return nil, voiceOutput{Message: result.Message, Retryable: result.Retryable,
			RetryAfter: result.RetryAfterSeconds}, nil
	}
	out := saveVoiceText(ctx, c, comment, in.TaskID, link.raw, result.Text)
	return nil, out, nil
}

func saveVoiceText(
	ctx context.Context, c *caller, original vikunja.TaskComment, taskID int64, link, text string,
) voiceOutput {
	result := voiceOutput{Text: &text}
	current, err := c.client.TaskComment(ctx, taskID, original.ID)
	if err != nil || current.Comment != original.Comment {
		result.Message = "Transcript ready. Comment changed or could not be reloaded before saving."
		return result
	}
	tag := strings.TrimSuffix(link, ">") + ` data-voice-transcript="` + html.EscapeString(text) + `">`
	body := strings.Replace(original.Comment, link, tag, 1)
	_, err = c.client.UpdateTaskComment(ctx, taskID, original.ID, vikunja.TaskCommentWrite{Comment: body})
	if err != nil {
		result.Message = "Transcript ready. Save unconfirmed. Reload the comment."
	}
	return result
}

type voiceLink struct {
	raw        string
	provider   string
	transcript *string
}

func voiceOpeningTag(content, source string) (voiceLink, bool) {
	tokens := xhtml.NewTokenizer(strings.NewReader(content))
	for {
		kind := tokens.Next()
		if kind == xhtml.ErrorToken {
			return voiceLink{}, false
		}
		if kind == xhtml.StartTagToken {
			link := voiceLink{raw: string(tokens.Raw())}
			token := tokens.Token()
			if token.Data != "a" {
				continue
			}
			var href string
			var voice bool
			for _, attr := range token.Attr {
				switch attr.Key {
				case "href":
					href = attr.Val
				case "data-voice-provider":
					voice = true
					link.provider = attr.Val
				case "data-voice-transcript":
					link.transcript = &attr.Val
				}
			}
			if href == source && voice {
				return link, true
			}
		}
	}
}
