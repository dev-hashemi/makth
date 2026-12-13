import { it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EchoCard, EchoSettings, quotedDraft } from '../Echo';
import { api } from '@utils/api';

vi.mock('@utils/api', () => ({api:{get:vi.fn(),put:vi.fn(),post:vi.fn()}}));
const card={status:'ready' as const,id:'a',entry_id:'e',source:'s',date:'2026-02-01T00:00:00Z',quote:'I left early.',observation:'Both mention leaving.'};

it('keeps the observation outside the marked draft',()=>{
 const draft=quotedDraft(card);
 expect(draft.content[0].attrs?.echoSource).toBe('s');
 expect(JSON.stringify(draft)).not.toContain(card.observation);
});
it('renders the exact passage and offers both dismissals',()=>{
 const act=vi.fn();
 render(<EchoCard card={card} act={act}/>);
 expect(screen.getByText(card.quote)).toBeTruthy();
 expect(screen.getByText('Not now')).toBeTruthy();
 fireEvent.click(screen.getByText('Not related'));
 expect(act).toHaveBeenCalledWith('not_related');
});
it('requires explicit consent before indexing history',async()=>{
 vi.mocked(api.get).mockResolvedValue({preferences:{echo:false}});
 vi.mocked(api.put).mockResolvedValue({preferences:{echo:true}});
 render(<EchoSettings/>);
 const button=await screen.findByRole('switch');
 expect(screen.getByText(/existing and future/)).toBeTruthy();
 expect(api.put).not.toHaveBeenCalled();
 fireEvent.click(button);
 await waitFor(()=>expect(api.put).toHaveBeenCalledWith('/auth/me/preferences',{echo:true}));
});
