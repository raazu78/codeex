# Gym AI — Form check

Use Node.js 22 or newer. From the repository root, run `cd camera-demo`. Run npm ci. Create .env.local in that folder with this line, replacing the placeholder with your own OpenAI API key:

    OPENAI_API_KEY=replace_with_your_key

Run npm run dev and open http://localhost:3000 in Chrome. Restart after changing the key. Never send or commit your key. The server defaults to gpt-4.1-mini. Optionally set OPENAI_VISION_MODEL to another image-capable Responses API model.

Start camera requests video only. Look at me captures one frame. Upload photo sends the chosen image immediately. Each action sends one JPEG through the local server to OpenAI and incurs API usage. Only submit images you have permission to share. The server requests store:false, which does not guarantee zero retention. Clear result only clears the displayed image and feedback. The preview is mirrored, the JPEG is not.

This is a local demo. Add authentication, rate limiting and request size limits before public deployment. Feedback is limited to visible details in one frame.

For integration, copy components/camera.tsx, components/camera.css, hooks/use-camera.ts and app/api/posture/route.ts. Install lucide-react. See app/page.tsx for the async onCapture handler. Use either this endpoint or your Realtime handler to avoid duplicate charges.

npm run build checks the production build. node standalone.mjs generates camera.html for offline camera testing only.

## Video review

Select Video review, choose an H.264 MP4 (up to 30 MB, 30 seconds in the browser), enter the exercise and check the preview. Analyze video sends the entire clip including audio to OpenAI. Avoid bystanders and sensitive audio. The standalone HTML supports preview only.

The Next.js server needs access to gpt-6.3-astra, Responses creation and Files upload/deletion. The route uses hosted video_read with an input_video_reference. It requests deletion even on analysis failure and requests a one-hour expiry at upload. This does not guarantee zero retention. API charges apply. Use a host that accepts multipart requests up to 31 MB and allows 180 seconds for server processing. The duration check is client-side. Enforce server-side media checks and quotas before public deployment.

Copy components/video-review.tsx, components/video-review.css and app/api/video/route.ts for team integration. Render <VideoReview offline={false}/> in a Next.js client component. Run node --test tests/video.mjs with Node 24 to test the route without API charges.
