interface Props {
  /** The question: "Novo por aqui?". */
  text: string;
  /** The link that answers it, drawn as the artboards' `br-link`. */
  action: string;
  onClick(): void;
}

/** The line under an entry form: a question and a link, as one sentence. The link is a button, because it goes through the router with state. */
export function EntryFoot({ text, action, onClick }: Props) {
  return (
    <p className="body m-0">
      {text}{" "}
      <button
        type="button"
        onClick={onClick}
        className="touch-target cursor-pointer border-0 bg-transparent p-0 font-semibold text-entry-accent underline outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        {action}
      </button>
    </p>
  );
}
