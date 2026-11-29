
function createTestFolder() {
    const folder = DriveApp.createFolder("LDCONNECT_TEST");

    console.log("Folder created successfully");
    console.log("Folder ID: " + folder.getId());
    console.log("Folder URL: " + folder.getUrl());
}
