import {test} from 'node:test';
import assert from 'node:assert/strict';
import {POST} from '../app/api/video/route.ts';

function request() {
  const body = new FormData();
  body.set('exercise','Squat');
  body.set('video', new Blob(['0000ftypmock'],{type:'video/mp4'}),'demo.mp4');
  return new Request('http://localhost/api/video',{method:'POST',body});
}

for (const mode of ['success','failed','no-read','cleanup-failed']) {
  test(mode, async t => {
    const key = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = 'test-only';
    t.after(() => {
      if (key === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = key;
    });
    const calls = [];
    t.mock.method(globalThis,'fetch',async (url,options) => {
      calls.push([url,options]);
      if (options.method === 'DELETE') return Response.json({deleted:mode !== 'cleanup-failed'});
      if (url.endsWith('/files')) return Response.json({id:'file-test'});
      if (mode === 'failed') return new Response(null,{status:403});
      return Response.json({status:'completed',output:[
        {type:'video_read_call',status:mode === 'no-read' ? 'incomplete':'completed'},
        {type:'message',content:[{type:'output_text',text:'Test feedback'}]}
      ]});
    });
    const response = await POST(request());
    assert.equal(calls.length,3);
    assert.equal(calls[0][1].body.get('expires_after[seconds]'),'3600');
    const payload = JSON.parse(calls[1][1].body);
    assert.equal(payload.model,'gpt-6.3-astra');
    assert.equal(payload.input[0].content[1].file_id,'file-test');
    assert.deepEqual(payload.tools,[{type:'video_read',execution:'server'}]);
    assert.equal(calls[2][1].method,'DELETE');
    assert.ok(calls[2][0].endsWith('/files/file-test'));
    assert.equal(response.headers.has('X-Video-Cleanup'),mode === 'cleanup-failed');
    assert.equal(response.status,['failed','no-read'].includes(mode)?502:200);
  });
}
