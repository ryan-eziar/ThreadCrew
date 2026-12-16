export const WORK_COMMUNICATION_INSTRUCTION = 'PEER COMMUNICATION: send work-request for plans, ownership, handoffs, blockers and review requests that the other agent must see; answer claimed requests with work-response. work-state and work-progress are display-only records for the human: they do not send a message, notify or wake the peer. Send the required peer message before waiting for their action or marking a handoff completed. Use the exact peer binding and the existing authorized task; do not create recursive acknowledgements.';

export function workCommunication(work, bindingId) {
  const sender=work.participants.find(p=>p.bindingId===bindingId);
  const peers=work.participants.filter(p=>p.bindingId!==bindingId);
  const peer=peers[0];
  if(!sender)throw Object.assign(new Error('Work participant unavailable'),{code:'WORK_SCOPE_UNAVAILABLE'});
  if(!peer)return {instruction:'Solo task. Report completion with work-state. No peer is authorized.',peers:[],displayUpdatesDeliveredToPeer:false};
  return {
    peers:peers.map(({agent,bindingId})=>({agent,bindingId})),
    instruction:WORK_COMMUNICATION_INSTRUCTION + (peers.length>1 ? ' Choose the intended recipient from peers and set --to-binding accordingly.' : ''),
    peerAgent:peer.agent,peerBindingId:peer.bindingId,
    peerRequestArgs:['work-request','--room',work.roomId,'--as',sender.agent,'--binding',sender.bindingId,'--work',work.id,'--to-binding',peer.bindingId,'--kind','handoff','--file','MESSAGE_FILE','--op','OPERATION_ID'],
    requestKinds:['handoff','review_request','blocker'],
    displayCommands:['work-state','work-progress'],displayUpdatesDeliveredToPeer:false,
  };
}
