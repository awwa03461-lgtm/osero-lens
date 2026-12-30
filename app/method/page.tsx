import type { Metadata } from 'next';
import { Fig, Hero, KindTag, Out, Section } from '@/components/ui';
import { CoverageTable, Gates } from '@/components/gates';
import { getStatus } from '@/server/data';
import { NETWORKS, NETWORK_IDS, HISTORY_START, FOUNDRY, VAULT_PLACES } from '@/lib/registry';
import { RULES_1_1 } from '@/lib/drops/rules';
import { date, shortHex, time } from '@/lib/format';
export const metadata: Metadata = { title: 'Method', description: 'Definitions, sources, checks and limits behind every number on Osero Lens.' };
export const revalidate = 300;
export default async function Method() {
  const st = await getStatus();
  return <>
    <Hero title="Method" lead="What each number means, where it comes from, how it is checked and what it cannot tell you." />
    <Section title="Reading the numbers"><ul className="key"><li><Fig>Solid line</Fig> read directly from a contract</li><li><Fig kind="reported">Dashed line</Fig> stated by someone else and not verified here</li><li><Fig kind="estimated">Dotted line</Fig> calculated by Osero Lens from public data, with the rules below</li></ul><p className="row" style={{ justifyContent: 'flex-start' }}><KindTag kind="onchain" /><KindTag kind="reported" /><KindTag kind="estimated" /><span>The same three words mark the large numbers.</span></p><p>A number that is missing says so. It is never replaced by a guess or an old value without its date.</p></Section>
    <Section title="Definitions"><table className="stack"><tbody>
      <tr><td>Attributed capital</td><td className="dim">sUSDS that entered with referral code 3000 and has not left, while the wallet&rsquo;s latest code on that network is 3000. Withdrawals and transfers remove the newest sUSDS first.</td></tr>
      <tr><td>Tagged balance</td><td className="dim">All sUSDS of a wallet whose latest code is 3000, including sUSDS that arrived by transfer.</td></tr>
      <tr><td>Cumulative deposits</td><td className="dim">Dollar value of every deposit with code 3000 at the moment it was made. A deposit within seven days after the same wallet took money out, on any network, is reported as moved and not as new.</td></tr>
      <tr><td>Wallet</td><td className="dim">One address. A person can have several, and an address can be a contract.</td></tr>
      <tr><td>Stayed</td><td className="dim">Still $100 or more of attributed capital when that day closed.</td></tr>
    </tbody></table></Section>
    <Section title="No double counting"><ul><li>sUSDS that arrives by transfer or bridge is never attributed. A move between networks lowers one side and does not raise the other.</li><li>Osero, partner and Sky figures are never added together.</li><li>Yearn shares posted elsewhere, Yield+ strategy funds and code 3009 are not part of Osero&rsquo;s attributed capital.</li></ul></Section>
    <Section title="Checks before publishing" note={st.ok ? `Last run ${time(st.asOf)}` : st.reason}>{st.ok ? <Gates gates={st.value.gates} /> : <ul><li>History has no missing block on any network.</li><li>Every wallet balance rebuilt from events equals the balance on the chain.</li><li>A second data provider shows the same deposits in random block windows.</li><li>Each Osero deposit has its sUSDS transfer in the same transaction.</li></ul>}<p>If one check fails, capital figures are held back until it passes again.</p></Section>
    <Section title="Coverage" note={`Deposits are read from ${date(HISTORY_START)}, more than three months before the first known Osero deposit on Ethereum (15 April 2026). Wallet balances are read from their very first transfer.`}>{st.ok && st.value.coverage.length ? <CoverageTable rows={st.value.coverage} /> : <p className="dim">Coverage appears after the first sync.</p>}</Section>
    <Section title="Drops estimates"><ul>
      <li>They use the published rules, version by version, for each UTC day. Only finished days count.</li><li>sUSDS is valued with the savings rate stored on chain, not with a market price.</li><li>Yield+ leverage is rebuilt from the strategy&rsquo;s positions on Morpho. Yield+ shares are taken at $1 when they arrive, then follow the sUSDS rate, as the terms measure deposits in sUSDS. Real share prices are slightly higher, so this is a little low.</li><li>They cannot see who is excluded by the terms, private partner agreements, campaign awards, or corrections made by Osero.</li><li>Collateral in Flex Borrow is not recognised, because no verified contract address was found. Wallets that may be affected get a notice.</li>
    </ul><p>The calculation is tested against a second program, written separately in another language: 141 cases, including 120 random histories.</p></Section>
    <Section title="Sources"><table className="stack"><thead><tr><th>Data</th><th>Source</th></tr></thead><tbody>
      <tr><td>Event history</td><td data-l="Source">Envio HyperSync, cross-checked with public RPC nodes</td></tr><tr><td>Balances, debt and limits</td><td data-l="Source">Contract calls on Ethereum and Base</td></tr><tr><td>Drops rules</td><td data-l="Source"><Out href="https://www.osero.com/legal/drops-terms-of-service/1.0">Terms 1.0</Out>, <Out href={RULES_1_1.url}>Terms 1.1</Out></td></tr><tr><td>Spells</td><td data-l="Source"><Out href="https://github.com/osero-io/osero-spells">osero-io/osero-spells</Out> and the Sky forum</td></tr><tr><td>Documentation</td><td data-l="Source"><Out href="https://docs.osero.com/osero-foundry/deployed-contracts/deployed-contracts">docs.osero.com</Out></td></tr>
    </tbody></table></Section>
    <Section title="Contracts read"><table><tbody>
      {NETWORK_IDS.map((id) => { const n = NETWORKS[id]; return <tr key={id}><td>sUSDS on {n.label}</td><td className="r"><Out href={`${n.explorer}/address/${n.susds}`}><span className="mono">{shortHex(n.susds)}</span></Out></td></tr>; })}
      {NETWORK_IDS.filter((id) => NETWORKS[id].psm).map((id) => { const n = NETWORKS[id]; return <tr key={id}><td>Sky PSM on {n.label}</td><td className="r"><Out href={`${n.explorer}/address/${n.psm}`}><span className="mono">{shortHex(n.psm!)}</span></Out></td></tr>; })}
      {VAULT_PLACES.map((v) => <tr key={v.token}><td>{RULES_1_1.places[v.place].label}</td><td className="r"><Out href={`https://etherscan.io/address/${v.token}`}><span className="mono">{shortHex(v.token)}</span></Out></td></tr>)}
      <tr><td>Foundry ALM Proxy on Ethereum</td><td className="r"><Out href={`https://etherscan.io/address/${FOUNDRY.proxyEthereum}`}><span className="mono">{shortHex(FOUNDRY.proxyEthereum)}</span></Out></td></tr><tr><td>Foundry ALM Proxy on Base</td><td className="r"><Out href={`https://basescan.org/address/${FOUNDRY.proxyBase}`}><span className="mono">{shortHex(FOUNDRY.proxyBase)}</span></Out></td></tr>
    </tbody></table></Section>
    <Section title="Privacy"><ul><li>No wallet connection, signature, cookie, analytics or account.</li><li>An address you check is sent in the request body, not in the web address. Its public chain history is kept for up to seven days to answer faster, then deleted.</li><li>There is no list, ranking or export of wallets.</li></ul></Section>
  </>;
}
