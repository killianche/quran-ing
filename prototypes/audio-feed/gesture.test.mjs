import {strict as assert} from 'node:assert'
import {destination,seekPoint,gestureAxis} from '../../src/lib/feedGesture.ts'
const move = (dy, velocity=0, index=1) => destination(index,3,720,dy,velocity)
assert.equal(move(-225),2)
assert.equal(move(220),0)
assert.equal(move(50),1)
assert.equal(move(-50,-.9),2)
assert.equal(move(-50,.9),1)
assert.equal(move(-9,-2),1)
assert.equal(move(-450,0,2),2)
assert.equal(move(300,0,0),0)
assert.equal(gestureAxis(1,6,true),undefined)
for(const slider of [true,false]) {
  assert.equal(gestureAxis(11,34,slider),'y')
  assert.equal(gestureAxis(-2,-30,slider),'y')
  assert.equal(gestureAxis(0,0,slider),undefined)
}
for (const dx of [21,-21]){
  assert.equal(gestureAxis(dx,3,false),'ignore')
  assert.equal(gestureAxis(dx,3,true),'x')
}
assert.equal(seekPoint(120,-.5),0)
assert.equal(seekPoint(120,.5),60)
assert.equal(seekPoint(120,3),120)
assert.equal(seekPoint(0,.6),0)
import {shortLectures} from '../../src/lib/shortLectures.ts'
const tagged={id:'included',seconds:344,cover:'cover.jpg',tags:['Аудиолента']}
const other={id:'excluded',seconds:31,tags:['лекция']}
assert.equal(shortLectures([{l:other}]),undefined)
const queue=shortLectures([{l:other},{l:tagged},{l:tagged}])
assert.deepEqual(queue.lessons.map(l=>l.id),['included'])
assert.equal(tagged.historyKey,undefined)

import {feedLists, getFeedMode, setFeedMode} from '../../src/lib/feedLists.ts'
import {endAction} from '../../src/lib/podcastModel.ts'
const lesson=(id,author,topic)=>({id,author,topic,seconds:60,tags:['Аудиолента']})
const tracks=[lesson('a','Шейх А','Намаз'),lesson('b','Б','Намаз'),lesson('c','А','Сира')]
const lists=feedLists(tracks,{b:{week:1},a:{week:3},z:{week:10}},{history:{a:{at:Date.now(),done:true,seconds:60}},hidden:[]})
const ids=key=>lists.find(l=>l.key===key).lessons.map(l=>l.id)
assert.deepEqual(ids('all'),['a','b','c'])
assert.deepEqual(ids('week'),['a','b'])
assert.deepEqual(ids('topic:Намаз'),['a','b'])
assert.deepEqual(ids('author:А'),['a','c'])
assert.equal(ids('personal').includes('a'),false)
assert.deepEqual(feedLists(tracks).find(l=>l.key==='week').lessons,[])
assert.equal(getFeedMode(),'next')
setFeedMode('stop')
assert.equal(endAction(getFeedMode(),0,2),'stop')
setFeedMode('next')
assert.equal(endAction(getFeedMode(),0,2),'next')
assert.equal(endAction(getFeedMode(),1,2),'stop')
