import { createRoot } from 'react-dom/client'
import '../../styles.css'
import { EditorialReviewView } from './EditorialReviewView'

const root = document.getElementById('root')
if (!root) throw new Error('找不到政策稿复核页面')
createRoot(root).render(
  <main aria-labelledby="editorial-title" className="editorial-offline-main">
    <h1 id="editorial-title">政策稿复核</h1>
    <EditorialReviewView />
  </main>,
)
