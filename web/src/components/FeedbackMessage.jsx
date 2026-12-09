import './FeedbackMessage.css'

function FeedbackMessage({ id, variant = 'success', title, titleRef, children }) {
    const isError = variant === 'error'

    return (
        <section
            id={id}
            className={`feedback-message feedback-message--${variant}`}
            role={isError ? 'alert' : 'status'}
            aria-atomic="true"
        >
            <h3 ref={titleRef} tabIndex={titleRef ? -1 : undefined}>
                {title}
            </h3>
            <div className="feedback-message__content">
                {children}
            </div>
        </section>
    )
}

export default FeedbackMessage
