interface AskPanelProps {
  question: string
  answer: string
  isAsking: boolean
  fileName: string
  onQuestionChange: (v: string) => void
  onAsk: () => void
  onSuggestionClick: (q: string) => void
}

export function AskPanel({ question, answer, isAsking, fileName, onQuestionChange, onAsk, onSuggestionClick }: AskPanelProps) {
  return (
    <section className="ask-panel">
      <div className="ask-intro">
        <span className="ask-mark">✦</span>
        <div>
          <p className="eyebrow">ASK YOUR DATA</p>
          <h2>Have a question?</h2>
          <p>Get a direct answer from <strong>{fileName}</strong>.</p>
        </div>
      </div>
      <div className="question-box">
        <input
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={(event) => event.key === 'Enter' && onAsk()}
          placeholder="e.g. What is the total revenue by region?"
        />
        <button onClick={onAsk} disabled={isAsking}>{isAsking ? 'Thinking...' : 'Ask Atlas'} <span>↗</span></button>
      </div>
      {answer && <div className="answer"><strong>Atlas says</strong><p>{answer}</p></div>}
      <div className="suggestions">
        <button onClick={() => onSuggestionClick('What is driving revenue growth?')}>What is driving revenue growth?</button>
        <button onClick={() => onSuggestionClick('Which areas need attention?')}>Which areas need attention?</button>
        <button onClick={() => onSuggestionClick('Show me the biggest changes')}>Show me the biggest changes</button>
      </div>
    </section>
  )
}
