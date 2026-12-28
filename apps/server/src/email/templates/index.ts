import { migrationRequest } from "./migrationRequest";
import { inviteTemplate } from './inviteTemplate'
import { contactSupportTemplate } from './contactSupport'
import { adminActivityTemplate } from './adminActivity'

export const selectedTempalte=(name)=>{
  if(name==='migrationRequest'){
    return migrationRequest
  }else if(name==='contactSupport'){
    return contactSupportTemplate
  }else if(name==='adminActivity'){
    return adminActivityTemplate
  }else if(name==='project-invite'){
    return inviteTemplate
  }
  // An unknown name used to get the invite, so a wrong name would have mailed
  // someone "You're invited" with a dead button.
  throw new Error(`No email template named ${name}`)
}