export function AboutPage() {
  return (
    <>
      <div>
        <h1 className="sd-h1">What this app <b>is</b>, and isn't</h1>
        <p className="sd-deck">A working Fabric App built to test what the platform can do for a service desk. Read this before you trust it with real work.</p>
      </div>
      <div className="sd-split">
        <section className="wide">
          <h2 className="sd-h2">Fabric App features it uses</h2>
          <div className="sd-scroll">
            <table className="sd-table">
              <thead><tr><th>Feature</th><th>Where you see it</th></tr></thead>
              <tbody>
                <tr><td>SQL database with a GraphQL API</td><td>Tickets, comments, activity and team, read and written from the screens</td></tr>
                <tr><td>Data policies per table</td><td>Comments, activity and files are append-only; you can only create rows as yourself</td></tr>
                <tr><td>Server functions</td><td>Create ticket, status and priority changes, assignment, rating, desk numbers, escalation check</td></tr>
                <tr><td>File storage in OneLake</td><td>Ticket attachments, 10 MB each</td></tr>
                <tr><td>Semantic model connector</td><td>Insights tab, live DAX against the Power BI model</td></tr>
                <tr><td>Fabric single sign-on</td><td>No passwords; your Entra identity is the user</td></tr>
                <tr><td>Hosting and sharing</td><td>Served from the workspace and shared like any Fabric item</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <aside className="side">
          <section className="sd-panel">
            <h2 className="sd-h2" style={{ margin: 0 }}>Known limits</h2>
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5 }}>
              <li>Everyone with access is treated the same. There are no agent or manager roles.</li>
              <li>The workflow is checked by a server function, but the ticket table can still be updated by any signed-in member through the data API. It is a check, not a lock.</li>
              <li>A change and its activity entry are two writes, not one transaction. If the second fails, the log misses a line.</li>
              <li>No email, no notifications and no timers. The escalation check runs when someone presses the button.</li>
              <li>SLA rules are demo rules: base hours by priority, scaled by plan. No business hours or pauses.</li>
              <li>Desk numbers scan up to 5,000 tickets per call. Past that they say so.</li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
